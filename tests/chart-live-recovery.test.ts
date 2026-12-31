import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { KlineQuery, MarketDataPort } from "@/core/application/ports/market-data-port";
import type { Candle, Timeframe } from "@/core/domain/models";
import type { LiveAnalysis } from "@/presentation/hooks/use-live-analysis";
import type { HistoryLoad, LoadHistoryOptions } from "@/core/application/market-data/history-loader";
import * as candleOperations from "@/core/domain/market/candles";
import * as exchanges from "@/core/domain/market/exchange";
import * as timeframes from "@/core/domain/market/timeframe";
import * as recovery from "@/core/application/market-data/live-recovery";
import * as sources from "@/core/application/market-data/source-selection";
import * as failures from "@/shared/lib/read-failure";
import * as lifecycle from "@/core/domain/analysis/setup-lifecycle";
import * as filters from "@/core/domain/analysis/signal-filters";
import * as signatures from "@/core/domain/analysis/setup-signature";

const candle = (time: number): Candle => ({ time, open: 100, high: 103, low: 99, close: 101, volume: 10 });
const ticker = (symbol: string) => ({ symbol, lastPrice: 101, priceChange: 1, priceChangePercent: 1, highPrice: 103, lowPrice: 99, quoteVolume: 1000, volume: 10 });
const published = (symbol: string, timeframe: Timeframe = "15m", exchange: "binance" | "bybit" | null = "binance") => ({
  symbol, timeframe, exchange, direction: "long", entry: 100, target1: 110, target2: 120, stopLoss: 90,
  confidence: 80, zoneTop: 100, zoneBottom: 95, zoneBaseTime: 1_799_998_200, status: "Running",
});

test("recovery pages every missed interval beyond the exchange's 1000-row limit", async () => {
  const queries: KlineQuery[] = [];
  const marketData: MarketDataPort = {
    fetchTicker24h: async () => ticker("ZECUSDT"),
    fetchTickers24h: async () => assert.fail("Unexpected batch"),
    fetchKlines: async (query: KlineQuery) => {
      queries.push(query);
      const first = query.startTime! / 1000;
      return Array.from({ length: query.limit! }, (_, index) => candle(first + index * 900));
    },
  };
  const { candles: rows, ticker: latest } = await recovery.recoverLiveSnapshot(marketData, "ZECUSDT", "15m", 900, 900 * 2501);
  assert.equal(latest.symbol, "ZECUSDT");
  assert.equal(rows.length, 2501);
  assert.deepEqual(queries.map((query) => query.limit), [1000, 1000, 501]);
  assert.equal(recovery.hasCandleGap(rows, "15m"), false);
  assert.equal(rows.at(-1)?.time, 900 * 2501);
});

test("missing recovery bars never become a supposedly complete lifecycle tape", async () => {
  const marketData: MarketDataPort = {
    fetchTicker24h: async () => ticker("ZECUSDT"),
    fetchTickers24h: async () => assert.fail("Unexpected batch"),
    fetchKlines: async () => [candle(900), candle(2700)],
  };
  await assert.rejects(recovery.recoverLiveSnapshot(marketData, "ZECUSDT", "15m", 900, 2700), /missing candle/);
  const controller = new AbortController(); controller.abort(new Error("cancelled"));
  await assert.rejects(recovery.recoverLiveSnapshot(marketData, "ZECUSDT", "15m", 900, 2700, controller.signal), /cancelled/);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function hookHarness(bitunixDefault = false) {
  let now = 1_800_000_000_000;
  let online = true;
  let symbol = "ZECUSDT";
  let timeframe: Timeframe = "15m";
  let selectedSignature: string | undefined;
  let analysisStatus = "Running";
  let dirty = true;
  let cursor = 0;
  let result!: LiveAnalysis;
  let nextTimer = 0;
  let setupReads = 0;
  let historyReads = 0;
  let listingReads = 0;
  let nextHistory: ((options: LoadHistoryOptions) => Promise<HistoryLoad>) | null = null;
  let nextSetup: ((signal: AbortSignal) => Promise<unknown>) | null = null;
  let plan: unknown = published(symbol);
  let failBinance = false;
  let failKlines = false;
  let failTicker = false;
  let quote = 101;
  let omitRecoveryCandle = false;
  let holdKlines: ReturnType<typeof deferred<Candle[]>> | null = null;
  const slots: Array<unknown> = [];
  const effects: Array<{ run: () => (() => void) | undefined; previous?: () => void; index: number }> = [];
  const timers = new Map<number, { at: number; interval?: number; callback: () => void }>();
  const listeners = new Map<string, Set<() => void>>();
  const reads: Array<{ exchange: string; query?: KlineQuery; symbol: string }> = [];
  const planUrls: string[] = [];
  const dispatched: string[] = [];
  const engine: Array<{ symbol: string; timeframe: string; exchange: string; candles: Candle[]; ticker: ReturnType<typeof ticker>; setup: unknown; options: Record<string, unknown> }> = [];
  const sockets: Array<{ update: (value: { symbol: string; candle?: Candle; ticker?: ReturnType<typeof ticker> }) => void; status: (value: string) => void; stopped: boolean }> = [];
  const addEventListener = (name: string, callback: () => void) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(callback); };
  const removeEventListener = (name: string, callback: () => void) => listeners.get(name)?.delete(callback);
  const schedule = (callback: () => void, delay: number, interval?: number) => { const id = ++nextTimer; timers.set(id, { callback, at: now + delay, interval }); return id; };
  class ClockDate extends Date {
    constructor(value?: string | number) { super(value ?? now); }
    static now() { return now; }
  }
  function provider(exchange: string): MarketDataPort {
    return {
      fetchTickers24h: async () => [],
      fetchTicker24h: async (requested) => {
        reads.push({ exchange, symbol: requested });
        if (exchange === "binance" && failBinance) throw new Error("Binance unavailable");
        if (failTicker) { failTicker = false; throw new Error("Ticker unavailable"); }
        return { ...ticker(requested), lastPrice: quote };
      },
      fetchKlines: async (query) => {
        reads.push({ exchange, query, symbol: query.symbol });
        if (holdKlines) { const held = holdKlines; holdKlines = null; return held.promise; }
        if (exchange === "binance" && failBinance) throw new Error("Binance unavailable");
        if (failKlines) throw new Error("Candle unavailable");
        const step = timeframes.TIMEFRAME_SECONDS[query.timeframe];
        if (query.startTime !== undefined) {
          const rows = Array.from({ length: query.limit! }, (_, index) => candle(query.startTime! / 1000 + index * step));
          return omitRecoveryCandle ? rows.filter((_, index) => index !== 1) : rows;
        }
        const latest = Math.floor(now / 1000 / step) * step;
        return [candle(latest - step * 2), candle(latest - step), candle(latest)];
      },
    };
  }
  const sourceList = [
    { exchange: "binance", marketData: provider("binance"), pinnedOnly: bitunixDefault },
    { exchange: "bybit", marketData: provider("bybit"), pinnedOnly: bitunixDefault },
    { exchange: "bitunix", marketData: provider("bitunix") },
  ];
  const exports: Record<string, unknown> = {};
  runInNewContext(ts.transpileModule(readFileSync("src/presentation/hooks/use-live-analysis.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports, Date: ClockDate, Error, DOMException, AbortController, Event,
    AbortSignal: { any: AbortSignal.any, timeout: (ms: number) => { const controller = new AbortController(); schedule(() => controller.abort(new DOMException("Timed out", "TimeoutError")), ms); return controller.signal; } },
    require: (name: string) => ({
      react: {
        useState: (initial: unknown) => { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], (value: unknown) => { const next = typeof value === "function" ? (value as (prior: unknown) => unknown)(slots[index]) : value; if (!Object.is(slots[index], next)) { slots[index] = next; dirty = true; } }]; },
        useRef: (initial: unknown) => { const index = cursor++; if (!(index in slots)) slots[index] = { current: initial }; return slots[index]; },
        useCallback: (callback: unknown) => { const index = cursor++; if (!(index in slots)) slots[index] = callback; return slots[index]; },
        useEffect: (run: () => (() => void) | undefined, dependencies: unknown[]) => { const index = cursor++; const previous = slots[index] as { dependencies: unknown[]; cleanup?: () => void } | undefined; if (previous && dependencies.every((value, item) => Object.is(value, previous.dependencies[item]))) return; effects.push({ run, previous: previous?.cleanup, index }); slots[index] = { dependencies }; },
      },
      "@/core/application/market-data/source-selection": sources,
      "@/core/application/market-data/live-recovery": recovery,
      "@/core/application/market-data/history-loader": { HISTORY_PAGE_SIZE: 1000, fetchListingTime: async () => { listingReads++; return null; }, loadHistory: async (options: LoadHistoryOptions) => { historyReads++; const loader = nextHistory; nextHistory = null; return loader ? loader(options) : { candles: [], truncated: false, fromSeconds: 0 }; } },
      "@/core/application/market-data/history-plan": { estimateRangeCandles: () => bitunixDefault ? 2161 : 100 },
      "@/core/domain/market/exchange": exchanges,
      "@/core/domain/market/timeframe": timeframes,
      "@/core/domain/market/candles": candleOperations,
      "@/core/domain/analysis/setup-lifecycle": lifecycle,
      "@/core/domain/analysis/signal-filters": filters,
      "@/core/domain/analysis/setup-signature": signatures,
      "@/core/domain/analysis/analysis-engine": { buildAnalysisResult: (requested: string, _base: string, _quote: string, interval: string, exchange: string, candles: Candle[], latestTicker: ReturnType<typeof ticker>, setup: unknown, _locale: unknown, options: Record<string, unknown>) => { engine.push({ symbol: requested, timeframe: interval, exchange, candles, ticker: latestTicker, setup, options }); return { pair: { symbol: requested }, pattern: { status: analysisStatus }, chartData: { candles } }; } },
      "@/infrastructure/market-data/market-data-provider": { marketDataSources: sourceList },
      "@/infrastructure/market-data/binance-stream-client": { subscribeBinanceMarket: (_symbol: string, _timeframe: string, update: (value: unknown) => void, status: (value: string) => void) => { const socket = { update, status, stopped: false }; sockets.push(socket); return () => { socket.stopped = true; }; } },
      "@/presentation/hooks/use-ui-preference": { useLocale: () => ({ locale: "en" }) },
      "@/shared/lib/read-failure": failures,
    } as Record<string, unknown>)[name] ?? (() => { throw new Error(`Unexpected import ${name}`); })(),
    document: { visibilityState: "visible", addEventListener, removeEventListener },
    navigator: { get onLine() { return online; } },
    window: { addEventListener, removeEventListener, dispatchEvent: (event: Event) => { dispatched.push(event.type); for (const callback of listeners.get(event.type) ?? []) callback(); return true; } },
    setTimeout: (callback: () => void, delay: number) => schedule(callback, delay), clearTimeout: (id: number) => timers.delete(id),
    setInterval: (callback: () => void, delay: number) => schedule(callback, delay, delay), clearInterval: (id: number) => timers.delete(id),
    fetch: async (_url: string, options: { signal: AbortSignal }) => {
      planUrls.push(_url);
      setupReads++;
      const loader = nextSetup;
      nextSetup = null;
      if (loader) return loader(options.signal);
      options.signal.throwIfAborted();
      return Response.json({ setup: plan });
    },
  });
  function render() {
    for (let pass = 0; dirty && pass < 10; pass++) {
      dirty = false; cursor = 0;
      result = (exports.useLiveAnalysis as (symbol: string, timeframe: Timeframe, range: string, enabled: boolean, signature?: string) => LiveAnalysis)(symbol, timeframe, "month", true, selectedSignature);
    }
    for (const effect of effects.splice(0)) { effect.previous?.(); (slots[effect.index] as { cleanup?: () => void }).cleanup = effect.run(); }
  }
  const flush = async () => { for (let item = 0; item < 30; item++) { render(); await Promise.resolve(); } render(); };
  return {
    reads, sockets, engine, timers, flush, planUrls, dispatched,
    signature: (value: string) => { selectedSignature = value; dirty = true; render(); },
    status: (value: string) => { analysisStatus = value; },
    view: () => result,
    setupReads: () => setupReads,
    historyReads: () => historyReads,
    listingReads: () => listingReads,
    historyResponse: (callback: (options: LoadHistoryOptions) => Promise<HistoryLoad>) => { nextHistory = callback; },
    setPrice: (value: number) => { quote = value; },
    setPlan: (value: unknown) => { plan = value; },
    setupResponse: (callback: (signal: AbortSignal) => Promise<unknown>) => { nextSetup = callback; },
    bybitOnly: () => { failBinance = true; },
    failCandles: (value = true) => { failKlines = value; },
    missRecoveryBar: (value = true) => { omitRecoveryCandle = value; },
    failNextTicker: () => { failTicker = true; },
    deferCandles: () => { const pending = deferred<Candle[]>(); holdKlines = pending; return pending; },
    switchTo: (nextSymbol: string, nextTimeframe: Timeframe = "15m") => { symbol = nextSymbol; timeframe = nextTimeframe; dirty = true; render(); },
    event: (name: string) => { if (name === "offline") online = false; if (name === "online") online = true; for (const callback of listeners.get(name) ?? []) callback(); },
    elapse: (ms: number) => { now += ms; for (const timer of timers.values()) timer.at += ms; },
    advance: async (ms: number) => { await flush(); const end = now + ms; while (true) { const due = [...timers].filter(([, value]) => value.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; const [id, value] = due; now = value.at; if (value.interval) value.at += value.interval; else timers.delete(id); value.callback(); await flush(); } now = end; await flush(); },
    stop: () => { for (const slot of slots) (slot as { cleanup?: () => void })?.cleanup?.(); },
  };
}

test("a full Bitunix window loads alongside the publication but never paints without confirmation", async () => {
  const h = hookHarness(true);
  const plan = { ...published("ZECUSDT"), exchange: "bitunix" };
  const publication = deferred<Response>();
  h.setupResponse(() => publication.promise);
  const market = h.deferCandles();
  const bars = Array.from({ length: 1000 }, (_, i) => candle(1_800_000_000 - (999 - i) * 900));
  await h.flush();
  assert.equal(h.setupReads(), 1);
  assert.equal(h.reads.find(r => r.query)?.query?.limit, 1000);
  market.resolve(bars);
  await h.flush();
  assert.equal(h.engine.length, 0);
  publication.resolve(Response.json({ setup: plan }));
  await h.flush();
  assert.equal(h.reads.filter(r => r.query).length, 1);
  assert.deepEqual(h.engine.at(-1)?.setup, plan);
  assert.deepEqual(Array.from(h.view().analysis!.chartData.candles), bars);
  h.stop();
});

test("an older publication cancels the speculative market without waiting or mixing feeds", async () => {
  const h = hookHarness(true);
  const unused = h.deferCandles();
  await h.flush();
  const probe = h.reads.find(r => r.exchange === "bitunix" && r.query);
  assert.equal(probe?.query?.signal?.aborted, true);
  assert.equal(h.view().exchange, "binance");
  assert.deepEqual(h.engine.at(-1)?.setup, published("ZECUSDT"));
  unused.resolve([candle(1_800_000_000)]);
  await h.flush();
  assert.ok(h.engine.every(read => read.exchange === "Binance"));
  h.stop();
});

test("the first parallel read cannot carry prices through a slow publication or candle rollover", async () => {
  for (const delay of [2_100, 900_000]) {
    const h = hookHarness(true);
    const publication = deferred<Response>();
    h.setupResponse(() => publication.promise);
    await h.flush();
    h.elapse(delay);
    h.setPrice(105);
    const plan = { ...published("ZECUSDT"), exchange: "bitunix" };
    publication.resolve(Response.json({ setup: plan }));
    await h.flush();
    assert.equal(h.reads.filter(r => r.query).length, 2);
    assert.equal(h.engine.at(-1)?.ticker.lastPrice, 105);
    assert.deepEqual(h.engine.at(-1)?.setup, plan);
    assert.equal(h.engine.at(-1)?.candles.at(-1)?.time, delay === 900_000 ? 1_800_000_900 : 1_800_000_000);
    h.stop();
  }
});

test("a closed-only Bitunix window immediately reconciles the missing live bar and retains all levels", async () => {
  const h = hookHarness(true);
  const plan = { ...published("ZECUSDT"), exchange: "bitunix" };
  h.setPlan(plan);
  const first = h.deferCandles();
  const bars = Array.from({ length: 1000 }, (_, i) => candle(1_800_000_000 - (1000 - i) * 900));
  first.resolve(bars);
  await h.flush();
  assert.equal(h.reads.filter(r => r.query).length, 2);
  await h.advance(400);
  assert.deepEqual(Array.from(h.view().analysis!.chartData.candles), [...bars, candle(1_800_000_000)]);
  assert.equal(h.view().connectionState, "polling");
  assert.deepEqual(h.engine.at(-1)?.setup, plan);
  h.stop();
});

test("a rapid switch aborts both pending reads and late results cannot replace the next setup", async () => {
  const h = hookHarness(true);
  const publication = deferred<Response>();
  const market = h.deferCandles();
  let setupSignal: AbortSignal | undefined;
  h.setupResponse(signal => { setupSignal = signal; return publication.promise; });
  await h.flush();
  const old = h.reads.find(r => r.query);
  const plan = { ...published("BTCUSDT", "1H"), exchange: "bitunix" };
  h.setPlan(plan);
  h.switchTo("BTCUSDT", "1H");
  await h.flush();
  assert.ok(setupSignal?.aborted && old?.query?.signal?.aborted);
  publication.resolve(Response.json({ setup: published("ZECUSDT") }));
  market.resolve([candle(1_800_000_000)]);
  await h.flush();
  assert.deepEqual(h.engine.at(-1)?.setup, plan);
  assert.ok(h.engine.every(read => read.symbol === "BTCUSDT" && read.timeframe === "1H"));
  h.stop();
});

test("Bitunix opens the full chart without a listing probe and pages backwards only on scroll", async () => {
  for (const timeframe of timeframes.TIMEFRAMES) {
    const h = hookHarness();
    const step = timeframes.TIMEFRAME_SECONDS[timeframe];
    const plan = { ...published("ZECUSDT", timeframe), exchange: "bitunix" };
    h.setPlan(plan);
    const first = h.deferCandles();
    h.switchTo(plan.symbol, timeframe);
    const initial = Array.from({ length: 1000 }, (_, i) => candle(1_800_000_000 - (999 - i) * step));
    first.resolve(initial);
    await h.flush();
    assert.equal(h.listingReads(), 0);
    assert.equal(h.historyReads(), 0);
    assert.deepEqual(h.reads.filter(r => r.query).map(r => r.query?.limit), [1000]);
    assert.deepEqual(Array.from(h.view().analysis!.chartData.candles), initial);
    assert.equal(h.view().history.loading, false);
    assert.equal(h.view().history.reachedStart, false);

    const oldest = initial[0].time;
    const older = [candle(oldest - 2 * step), candle(oldest - step)];
    const page = h.deferCandles();
    const request = h.view().loadMoreHistory();
    assert.equal(h.reads.at(-1)?.query?.endTime, oldest * 1000 - 1);
    assert.equal(h.reads.at(-1)?.query?.startTime, undefined);
    page.resolve(older);
    await request;
    await h.advance(400);
    assert.deepEqual(Array.from(h.view().analysis!.chartData.candles), [...older, ...initial]);
    assert.deepEqual(Array.from(h.engine.at(-1)!.candles), initial);
    assert.deepEqual(h.engine.at(-1)?.setup, plan);

    const end = h.deferCandles();
    const lastRequest = h.view().loadMoreHistory();
    assert.equal(h.reads.at(-1)?.query?.endTime, older[0].time * 1000 - 1);
    end.resolve([]);
    await lastRequest;
    await h.flush();
    assert.equal(h.view().history.reachedStart, true);
    await h.view().loadMoreHistory();
    assert.equal(h.reads.filter(r => r.query).length, 3);
    h.stop();
  }
});

test("a broken Bitunix history page retries at the same boundary without inventing trades", async () => {
  const h = hookHarness();
  h.setPlan({ ...published("ZECUSDT"), exchange: "bitunix" });
  const oldest = 1_799_998_200;
  const initial = [{ ...candle(oldest), open: 105 }, candle(oldest + 900), candle(oldest + 1800)];
  const previous = { ...candle(oldest - 900), high: 105, close: 105 };
  const first = h.deferCandles();
  first.resolve(initial);
  await h.flush();
  for (const broken of [[candle(oldest - 1800)], [candle(oldest - 2700), previous], [candle(oldest - 900)]]) {
    const page = h.deferCandles();
    const request = h.view().loadMoreHistory();
    page.resolve(broken);
    await request;
    await h.flush();
    assert.ok(h.view().history.error);
    assert.equal(h.view().history.reachedStart, false);
    assert.deepEqual(Array.from(h.view().analysis!.chartData.candles), initial);
  }
  const recovery = h.deferCandles();
  h.view().retry();
  recovery.resolve([previous]);
  await h.advance(400);
  assert.equal(h.view().history.error, null);
  assert.deepEqual(Array.from(h.view().analysis!.chartData.candles), [previous, ...initial]);
  const pages = h.reads.filter(r => r.query?.startTime === undefined && r.query?.endTime !== undefined);
  assert.deepEqual(pages.map(r => r.query?.endTime), Array(4).fill(oldest * 1000 - 1));
  h.stop();
});

test("a fresh Bitunix ticker with only closed bars keeps the plan but waits for the current candle", async () => {
  const h = hookHarness();
  const plan = { ...published("ZECUSDT"), exchange: "bitunix" };
  h.setPlan(plan);
  const initial = h.deferCandles();
  await h.flush();
  h.missRecoveryBar(); // The immediate tail repair also lacks an interval.
  initial.resolve([candle(1_799_998_200), candle(1_799_999_100)]);
  await h.flush();
  assert.equal(h.view().connectionState, "delayed");
  assert.equal(h.view().lastUpdated, null);
  assert.equal((h.engine.at(-1)?.setup as typeof plan).entry, plan.entry);
  h.missRecoveryBar(false);
  await h.advance(4_000);
  assert.equal(h.view().connectionState, "polling");
  await h.advance(400); // allow the throttled chart repaint
  assert.equal(h.engine.at(-1)?.candles.at(-1)?.time, 1_800_000_000);
  h.stop();
});

test("a held Bitunix setup waits for verification, then refreshes the same plan within 15 seconds", async () => {
  const h = hookHarness();
  const plan = { ...published("ZECUSDT"), exchange: "bitunix" };
  h.setPlan({ ...plan, verificationPending: true });
  await h.flush();
  assert.equal(h.view().setupState, "verifying");
  assert.equal(h.engine.at(-1)?.options.verificationPending, true);
  assert.equal(h.engine.at(-1)?.options.evaluateLifecycle, false);
  assert.equal((h.engine.at(-1)?.setup as typeof plan).entry, plan.entry);
  assert.equal(h.dispatched.length, 0);
  h.setPlan(plan);
  await h.advance(15_000);
  assert.equal(h.setupReads(), 2);
  assert.equal(h.view().setupState, "published");
  assert.equal(h.engine.at(-1)?.options.verificationPending, false);
  assert.equal(h.engine.at(-1)?.options.evaluateLifecycle, false);
  h.stop();
});

test("a Bitunix ticker touching entry, TP1, TP2 or SL cannot confirm a fill or exit", async () => {
  for (const direction of ["long", "short"]) {
    const long = direction === "long";
    const plan = { ...published("ZECUSDT"), direction, exchange: "bitunix",
      target1: long ? 110 : 90, target2: long ? 120 : 80, stopLoss: long ? 90 : 110 };
    for (const [status, quote] of [
      ["Limit Order", plan.entry], ["Limit Order", plan.target1], ["Running", plan.target1],
      ["Filled", plan.stopLoss], ["Target 1 reached", plan.target2], ["Target 1 reached", plan.stopLoss],
    ] as const) {
      const h = hookHarness();
      h.setPlan({ ...plan, status });
      h.setPrice(long ? 101 : 99);
      await h.flush();
      assert.equal(h.view().setupState, "published");
      h.setPrice(quote);
      await h.advance(4_000);
      assert.equal(h.view().setupState, "verifying");
      assert.equal(h.engine.at(-1)?.options.verificationPending, true);
      assert.equal(h.engine.at(-1)?.options.evaluateLifecycle, false);
      assert.equal((h.engine.at(-1)?.setup as typeof plan).entry, 100);
      assert.equal(h.dispatched.length, 0);
      h.setPrice(long ? 101 : 99);
      await h.advance(4_000);
      assert.equal(h.view().setupState, "verifying", "a price reversal cannot confirm the outcome");
      h.setPlan({ ...plan, status: "Target 2 reached" });
      await h.advance(7_000);
      assert.equal(h.view().setupState, "published");
      assert.equal(h.engine.at(-1)?.options.verificationPending, false);
      h.stop();
    }
  }
});

test("published metadata clears immediately on a coin switch and ignores late prior responses", async () => {
  const h = hookHarness(); h.setPlan(published("ZECUSDT", "1H")); await h.flush();
  assert.equal(h.view().publishedTimeframe, "1H");
  const late = deferred<unknown>(); h.setupResponse(() => late.promise);
  h.switchTo("BTCUSDT");
  assert.equal(h.view().publishedTimeframe, null);
  assert.equal(h.view().analysis, null);
  await h.flush();
  h.setPlan(published("ETHUSDT")); h.switchTo("ETHUSDT"); await h.flush();
  late.resolve(Response.json({ setup: published("BTCUSDT", "1H") })); await h.flush();
  assert.equal(h.view().publishedTimeframe, "15m");
  assert.equal(h.view().analysis?.pair.symbol, "ETHUSDT");
  assert.equal(h.view().setupState, "published");
  assert.equal(h.sockets.filter((socket) => !socket.stopped).length, 1);
  h.stop();
});

test("a published Bybit venue uses Bybit for every read and never subscribes Binance", async () => {
  const h = hookHarness(); h.setPlan(published("ZECUSDT", "15m", "bybit")); await h.flush();
  assert.equal(h.view().exchange, "bybit");
  assert.equal(h.view().connectionState, "polling");
  assert.equal(h.sockets.length, 0);
  await h.advance(4000);
  assert.ok(h.reads.length > 2);
  assert.ok(h.reads.every((read) => read.exchange === "bybit"));
  assert.equal(h.engine.at(-1)?.exchange, "Bybit");
  h.stop();
});

test("failed or malformed plan reads are visible and cannot silently substitute local plans", async () => {
  for (const response of [new Response("{}", { status: 503 }), Response.json({ setup: published("OTHERUSDT") }), Response.json({ setup: { ...published("ZECUSDT"), entry: "100" } }), Response.json({ setup: { ...published("ZECUSDT"), timeframe: "constructor" } })]) {
    const h = hookHarness(); h.setupResponse(async () => response); await h.flush();
    assert.equal(h.view().setupState, "unavailable");
    assert.ok(h.view().setupError);
    assert.equal(h.engine.at(-1)?.options.publishedOnly, true);
    assert.equal(h.engine.at(-1)?.setup, null);
    h.stop();
  }
});

test("unknown legacy provenance preserves the stored plan without lifecycle replay", async () => {
  const h = hookHarness(); h.setPlan(published("ZECUSDT", "15m", null)); await h.flush();
  assert.equal(h.view().setupState, "legacy");
  assert.equal(h.engine.at(-1)?.options.evaluateLifecycle, false);
  assert.equal(h.engine.at(-1)?.options.publishedOnly, true);
  assert.equal((h.engine.at(-1)?.setup as { status: string }).status, "Running");
  h.stop();
});

test("a retryable plan refresh failure keeps the verified same-market plan with an explicit unavailable state", async () => {
  const h = hookHarness();
  const original = published("ZECUSDT", "15m", "bybit");
  h.setPlan(original); await h.flush();
  h.setupResponse(async () => new Response("{}", { status: 503 }));
  h.view().retry(); await h.flush(); await h.advance(400);
  assert.equal(h.view().setupState, "unavailable");
  assert.ok(h.view().setupError);
  assert.equal(h.view().publishedTimeframe, "15m");
  assert.equal((h.engine.at(-1)?.setup as typeof original)?.entry, original.entry);
  assert.equal(h.engine.at(-1)?.options.evaluateLifecycle, false);
  assert.ok(h.reads.every(row => row.exchange === "bybit"));
  await h.advance(2000);
  assert.equal(h.view().setupState, "published");
  assert.equal(h.view().setupError, null);
  h.stop();
});

test("definitive absence, denied access and malformed replacements clear a previously verified plan", async () => {
  for (const response of [Response.json({ setup: null }), new Response("{}", { status: 403 }), Response.json({ setup: published("OTHERUSDT") })]) {
    const h = hookHarness(); await h.flush();
    assert.ok(h.engine.at(-1)?.setup);
    h.setupResponse(async () => response); h.view().retry(); await h.flush(); await h.advance(400);
    assert.equal(h.engine.at(-1)?.setup, null);
    assert.equal(h.view().publishedTimeframe, null);
    h.stop();
  }
});

test("short visible ranges still request the full replay window for a published plan", async () => {
  const h = hookHarness(); await h.flush();
  assert.equal(h.reads.find(row => row.query)?.query?.limit, 1000);
  assert.ok(h.engine.every(render => render.options.showPublishedOutcome === true));
  h.stop();
  const missing = hookHarness(); missing.setPlan(null); await missing.flush();
  assert.equal(missing.reads.find(row => row.query)?.query?.limit, 100);
  missing.stop();
});

test("selecting a different publication for the same symbol resets the chart and ignores the late old response", async () => {
  const h = hookHarness(); h.signature("ZECUSDT|15m|long|1799998200"); await h.flush();
  assert.equal(new URL(h.planUrls[0], "https://coinsecret.io").searchParams.get("signature"), "ZECUSDT|15m|long|1799998200");
  const late = deferred<unknown>(); let previousSignal!: AbortSignal;
  h.setupResponse(signal => { previousSignal = signal; return late.promise; }); h.view().retry(); await h.flush();
  h.setPlan({ ...published("ZECUSDT"), entry: 105, zoneBaseTime: 1_799_999_100 });
  h.signature("ZECUSDT|15m|long|1799999100");
  assert.equal(h.view().analysis, null);
  assert.equal(h.view().publishedTimeframe, null);
  await h.flush();
  assert.equal(previousSignal.aborted, true);
  assert.equal(new URL(h.planUrls.at(-1)!, "https://coinsecret.io").searchParams.get("signature"), "ZECUSDT|15m|long|1799999100");
  late.resolve(Response.json({ setup: published("ZECUSDT") })); await h.flush();
  assert.equal((h.engine.at(-1)?.setup as { entry: number }).entry, 105);
  h.stop();
});

test("a same-symbol response for a different selected zone is rejected instead of showing the wrong trading plan", async () => {
  const h = hookHarness(); h.signature("ZECUSDT|15m|long|1799998200"); await h.flush();
  assert.ok(h.engine.at(-1)?.setup);
  h.setupResponse(async () => Response.json({ setup: { ...published("ZECUSDT"), zoneBaseTime: 1_799_999_100 } }));
  h.view().retry(); await h.flush(); await h.advance(400);
  assert.equal(h.view().setupState, "unavailable");
  assert.equal(h.view().publishedTimeframe, null);
  assert.equal(h.engine.at(-1)?.setup, null);
  h.stop();
});

test("confirmed terminal plan outcomes refresh the screener once per publication", async () => {
  const h = hookHarness(); await h.flush();
  h.status("Missed");
  const socket = h.sockets[0];
  const time = h.engine.at(-1)!.candles.at(-1)!.time;
  socket.update({ symbol: "ZECUSDT", candle: candle(time), ticker: ticker("ZECUSDT") });
  await h.flush(); await h.advance(400);
  assert.deepEqual(h.dispatched, ["coinsecret:signals-refresh"]);
  socket.update({ symbol: "ZECUSDT", candle: candle(time), ticker: ticker("ZECUSDT") });
  await h.flush(); await h.advance(400);
  assert.equal(h.dispatched.length, 1);
  h.setPlan({ ...published("ZECUSDT"), zoneBaseTime: 1_799_999_100 });
  h.view().retry(); await h.flush(); await h.advance(400);
  assert.equal(h.dispatched.length, 2);
  h.stop();
});

test("every initial, polling and websocket chart render preserves publication time", async () => {
  const h = hookHarness();
  const publishedAt = 1_799_999_000.123;
  h.setPlan({ ...published("ZECUSDT"), publishedAt });
  await h.flush();
  await h.advance(4000);
  h.sockets[0].update({ symbol: "ZECUSDT", candle: candle(h.engine.at(-1)!.candles.at(-1)!.time), ticker: ticker("ZECUSDT") });
  await h.advance(400);
  assert.ok(h.engine.length > 1);
  for (const render of h.engine) {
    assert.equal((render.setup as { publishedAt: number }).publishedAt, publishedAt);
  }
  h.stop();
});

test("an open socket is not live until actual current data arrives", async () => {
  const h = hookHarness(); await h.flush();
  const firstUpdate = h.view().lastUpdated;
  h.sockets[0].status("live"); await h.flush();
  assert.equal(h.view().connectionState, "polling");
  await h.advance(1000);
  h.sockets[0].update({ symbol: "ZECUSDT", candle: candle(h.engine.at(-1)!.candles.at(-1)!.time), ticker: ticker("ZECUSDT") }); await h.flush();
  assert.equal(h.view().connectionState, "live");
  assert.notEqual(h.view().lastUpdated, firstUpdate);
  h.stop();
});

test("offline recovery restores every missed candle before replay and exposes partial failure", async () => {
  const h = hookHarness(); await h.flush();
  const original = h.engine.at(-1)!.candles.at(-1)!.time;
  h.event("offline"); await h.advance(900 * 1000 * 6);
  assert.equal(h.view().connectionState, "delayed");
  h.missRecoveryBar(); h.event("online"); await h.flush();
  assert.equal(h.view().connectionState, "delayed");
  assert.ok(h.view().error);
  assert.equal(h.engine.at(-1)!.candles.at(-1)!.time, original);
  h.missRecoveryBar(false); h.view().retry(); await h.flush(); await h.advance(400);
  assert.equal(h.view().error, null);
  const recovered = h.engine.at(-1)!;
  assert.equal(recovered.candles.length, 9);
  assert.equal(recovery.hasCandleGap(recovered.candles, "15m"), false);
  assert.equal(recovered.options.evaluateLifecycle, true);
  h.stop();
});

test("polling retains the last successful timestamp when ticker fails and drains its pending candle sibling", async () => {
  const h = hookHarness(); await h.flush();
  const last = h.view().lastUpdated;
  h.failNextTicker(); const pending = h.deferCandles();
  await h.advance(4000);
  const count = h.reads.length;
  h.event("online"); h.view().retry(); await h.flush();
  assert.equal(h.reads.length, count);
  assert.equal(h.view().lastUpdated, last);
  pending.resolve([candle(h.engine.at(-1)!.candles.at(-1)!.time)]); await h.flush();
  assert.equal(h.view().connectionState, "delayed");
  h.view().retry(); await h.flush();
  assert.equal(h.view().error, null);
  h.stop();
});

test("successful absent and mismatched plans have distinct explicit states", async () => {
  const missing = hookHarness(); missing.setPlan(null); await missing.flush();
  assert.equal(missing.view().setupState, "missing");
  assert.equal(missing.engine.at(-1)?.options.publishedOnly, true);
  assert.equal(missing.engine.at(-1)?.setup, null);
  await missing.advance(4000);
  assert.ok(missing.engine.every(render => render.options.publishedOnly === true && render.setup === null));
  missing.stop();
  const mismatch = hookHarness(); mismatch.setPlan(published("ZECUSDT", "1H")); await mismatch.flush();
  assert.equal(mismatch.view().setupState, "mismatched");
  assert.equal(mismatch.view().publishedTimeframe, "1H");
  assert.equal(mismatch.engine.at(-1)?.options.publishedOnly, true);
  mismatch.stop();
});

test("timeframe switches abort the prior plan read and do not keep its late metadata", async () => {
  const h = hookHarness();
  const late = deferred<unknown>(); let previousSignal!: AbortSignal;
  h.setupResponse((signal) => { previousSignal = signal; return late.promise; }); await h.flush();
  h.setPlan(published("ZECUSDT", "1H")); h.switchTo("ZECUSDT", "1H"); await h.flush();
  assert.equal(previousSignal.aborted, true);
  late.resolve(Response.json({ setup: published("ZECUSDT", "15m") })); await h.flush();
  assert.equal(h.view().publishedTimeframe, "1H");
  assert.equal(h.view().analysis?.pair.symbol, "ZECUSDT");
  assert.equal(h.engine.at(-1)?.timeframe, "1H");
  h.stop();
});

test("a stalled plan request times out, is single-flight, and recovers without hiding its failure", async () => {
  const h = hookHarness();
  h.setupResponse((signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })));
  await h.flush(); h.view().retry(); h.event("online"); await h.flush();
  assert.equal(h.setupReads(), 1);
  await h.advance(10_000);
  assert.equal(h.view().setupState, "unavailable");
  assert.match(h.view().setupError!, /timed out/);
  assert.equal(h.view().analysis?.pair.symbol, "ZECUSDT");
  await h.advance(2000);
  assert.equal(h.view().setupState, "published");
  assert.equal(h.view().setupError, null);
  h.stop();
});

test("plan rate limiting honors Retry-After even through repeated manual retries", async () => {
  const h = hookHarness();
  h.setupResponse(async () => new Response("{}", { status: 429, headers: { "Retry-After": "10" } }));
  await h.flush();
  h.view().retry(); h.view().retry(); await h.flush();
  assert.equal(h.setupReads(), 1);
  await h.advance(9000);
  assert.equal(h.setupReads(), 1);
  await h.advance(1000);
  assert.equal(h.setupReads(), 2);
  assert.equal(h.view().setupState, "published");
  h.stop();
});

test("REST repairs the previous closed candle after its final websocket frame was missed", async () => {
  const h = hookHarness(); await h.flush();
  const priorTime = h.engine.at(-1)!.candles.at(-1)!.time;
  const pending = h.deferCandles();
  h.elapse(900_000);
  h.sockets[0].update({ symbol: "ZECUSDT", candle: candle(priorTime + 900) }); await h.flush();
  const read = h.reads.filter((row) => row.query).at(-1)!;
  assert.equal(read.query?.startTime, priorTime * 1000);
  h.elapse(900_000);
  h.sockets[0].update({ symbol: "ZECUSDT", candle: candle(priorTime + 1800) }); await h.flush();
  pending.resolve([{ ...candle(priorTime), high: 111 }, candle(priorTime + 900)]);
  await h.flush(); await h.advance(400);
  assert.equal(h.engine.at(-1)!.candles.find((row) => row.time === priorTime)?.high, 111);
  assert.equal(h.engine.at(-1)!.candles.at(-1)!.time, priorTime + 1800);
  assert.equal(h.engine.at(-1)!.options.evaluateLifecycle, false, "a newer rollover still requires its own closed-bar reconciliation");
  await h.advance(4000);
  assert.equal(h.engine.at(-1)!.options.evaluateLifecycle, true);
  assert.equal(h.view().error, null);
  h.stop();
});

test("fresh contiguous socket data avoids routine REST polls and keeps updating through a stalled manual read", async () => {
  const h = hookHarness(); await h.flush();
  const socket = h.sockets[0];
  const time = h.engine.at(-1)!.candles.at(-1)!.time;
  socket.status("live");
  socket.update({ symbol: "ZECUSDT", candle: candle(time), ticker: ticker("ZECUSDT") }); await h.flush();
  const reads = h.reads.length;
  await h.advance(4000);
  assert.equal(h.reads.length, reads, "a fresh stream needs no fallback poll");
  const pending = h.deferCandles(); h.view().retry(); await h.flush();
  await h.advance(4000);
  socket.update({ symbol: "ZECUSDT", candle: { ...candle(time), close: 107 }, ticker: { ...ticker("ZECUSDT"), lastPrice: 107 } });
  await h.flush(); await h.advance(400);
  const updated = h.view().lastUpdated;
  assert.equal(h.engine.at(-1)!.candles.at(-1)!.close, 107);
  assert.equal(h.engine.at(-1)!.ticker.lastPrice, 107);
  assert.equal(h.view().connectionState, "live");
  pending.resolve([candle(time - 900), candle(time)]); await h.flush(); await h.advance(400);
  assert.equal(h.engine.at(-1)!.candles.at(-1)!.close, 107, "an older REST response cannot replace the newer stream frame");
  assert.equal(h.engine.at(-1)!.ticker.lastPrice, 107);
  assert.equal(h.view().error, null);
  assert.ok(h.view().lastUpdated! >= updated!);
  h.stop();
});

test("history timeout retains contiguous partial pages and healthy current data, with a working retry", async () => {
  const h = hookHarness();
  const pending = deferred<HistoryLoad>();
  let attempt!: LoadHistoryOptions;
  const old = 1_800_000_000 - 900 * 4;
  h.historyResponse(async (options) => {
    attempt = options;
    options.onPartial?.([candle(old), candle(old + 900)]);
    return pending.promise;
  });
  await h.flush();
  const socket = h.sockets[0]; socket.status("live");
  socket.update({ symbol: "ZECUSDT", candle: candle(h.engine.at(-1)!.candles.at(-1)!.time), ticker: ticker("ZECUSDT") }); await h.flush();
  const lastUpdated = h.view().lastUpdated;
  pending.reject(new DOMException("Timed out", "TimeoutError")); await h.flush(); await h.advance(400);
  assert.equal(h.view().connectionState, "live");
  assert.equal(h.view().lastUpdated, lastUpdated);
  assert.equal(h.view().error, null);
  assert.match(h.view().history.error!, /Chart history request timed out/);
  assert.equal(h.view().history.loading, false);
  assert.equal(attempt.signal?.aborted, true);
  assert.equal(h.engine.at(-1)!.candles[0].time, old);
  assert.equal(recovery.hasCandleGap(h.engine.at(-1)!.candles, "15m"), false);
  attempt.onPartial?.([candle(old - 900)]); await h.flush();
  assert.equal(h.engine.at(-1)!.candles[0].time, old, "aborted sibling pages cannot alter the retained partial history");
  const reads = h.reads.length;
  h.view().retry(); await h.flush();
  assert.equal(h.historyReads(), 2);
  assert.equal(h.view().history.error, null);
  assert.equal(h.reads.length, reads, "history retry does not interrupt a healthy current stream");
  h.stop();
});

test("a socket reconnect through connecting reconciles candles before lifecycle replay resumes", async () => {
  const h = hookHarness(); await h.flush();
  const socket = h.sockets[0]; socket.status("live");
  socket.update({ symbol: "ZECUSDT", candle: candle(h.engine.at(-1)!.candles.at(-1)!.time), ticker: ticker("ZECUSDT") }); await h.flush();
  const reads = h.reads.length;
  const pending = h.deferCandles();
  socket.status("fallback"); socket.status("connecting"); socket.status("live"); await h.flush();
  assert.equal(h.reads.length, reads + 2);
  socket.update({ symbol: "ZECUSDT", ticker: { ...ticker("ZECUSDT"), lastPrice: 106 } }); await h.flush(); await h.advance(400);
  assert.equal(h.view().connectionState, "reconnecting");
  assert.equal(h.engine.at(-1)!.ticker.lastPrice, 106);
  assert.equal(h.engine.at(-1)!.options.evaluateLifecycle, false);
  const time = h.engine.at(-1)!.candles.at(-1)!.time;
  pending.resolve([candle(time - 900), candle(time)]); await h.flush(); await h.advance(400);
  assert.equal(h.view().connectionState, "live");
  assert.equal(h.engine.at(-1)!.options.evaluateLifecycle, true);
  h.stop();
});

test("ticker-only frames require current candles at rollover and cannot hide an incomplete REST response", async () => {
  for (const alreadyPolling of [false, true]) {
    const h = hookHarness(); await h.flush();
    const socket = h.sockets[0]; const time = h.engine.at(-1)!.candles.at(-1)!.time;
    socket.status("live"); socket.update({ symbol: "ZECUSDT", candle: candle(time), ticker: ticker("ZECUSDT") }); await h.flush();
    const reads = h.reads.length;
    const pending = h.deferCandles();
    if (alreadyPolling) { h.view().retry(); await h.flush(); }
    h.elapse(900_000);
    socket.update({ symbol: "ZECUSDT", ticker: { ...ticker("ZECUSDT"), lastPrice: 108 } }); await h.flush(); await h.advance(400);
    assert.equal(h.reads.length, reads + 2, "ticker messages cannot suppress recovery of a missing current candle");
    assert.equal(h.view().connectionState, "reconnecting");
    assert.equal(h.engine.at(-1)!.options.evaluateLifecycle, false);
    pending.resolve([candle(time - 900), candle(time)]); await h.flush();
    assert.equal(h.view().connectionState, "delayed");
    assert.ok(h.view().error);
    h.failCandles();
    socket.update({ symbol: "ZECUSDT", ticker: { ...ticker("ZECUSDT"), lastPrice: 109 } }); await h.flush();
    assert.equal(h.view().connectionState, "delayed");
    assert.ok(h.view().error, "a known candle gap cannot be cleared by a ticker-only frame");
    assert.equal(h.engine.at(-1)!.options.evaluateLifecycle, false);
    h.failCandles(false);
    h.view().retry(); await h.flush(); await h.advance(400);
    assert.equal(h.view().error, null);
    assert.equal(h.view().connectionState, "polling", "REST recovery does not claim a healthy candle stream");
    assert.equal(h.engine.at(-1)!.options.evaluateLifecycle, true);
    h.stop();
  }
});

test("missing historical intervals gate analysis without mislabeling healthy current candles", async () => {
  for (const failed of [false, true]) {
    const h = hookHarness();
    if (failed) h.setPlan(null);
    h.historyResponse(async (options) => {
      const older = [candle(1_800_000_000 - 900 * 5), candle(1_800_000_000 - 900 * 3)];
      if (failed) {
        options.onPartial?.(older);
        throw new DOMException("Timed out", "TimeoutError");
      }
      return { candles: older, truncated: false, fromSeconds: older[0].time };
    });
    await h.flush();
    const socket = h.sockets[0]; socket.status("live");
    socket.update({ symbol: "ZECUSDT", candle: candle(1_800_000_000), ticker: ticker("ZECUSDT") }); await h.flush(); await h.advance(400);
    assert.equal(h.view().connectionState, "live");
    assert.equal(h.view().error, null);
    assert.equal(h.engine.at(-1)!.options.publishedOnly, true);
    assert.equal(h.engine.at(-1)!.options.evaluateLifecycle, false);
    assert.equal(recovery.hasCandleGap(h.engine.at(-1)!.candles, "15m"), true);
    h.stop();
  }
});

test("fresh candle frames cannot suppress REST recovery when ticker frames stop", async () => {
  const h = hookHarness(); await h.flush();
  const socket = h.sockets[0]; const time = h.engine.at(-1)!.candles.at(-1)!.time;
  socket.status("live");
  socket.update({ symbol: "ZECUSDT", candle: candle(time), ticker: { ...ticker("ZECUSDT"), lastPrice: 110 } }); await h.flush();
  const reads = h.reads.length;
  for (let tick = 0; tick < 3; tick++) {
    await h.advance(4000);
    socket.update({ symbol: "ZECUSDT", candle: { ...candle(time), close: 111 } }); await h.flush();
    assert.equal(h.reads.length, reads);
    assert.equal(h.engine.at(-1)!.ticker.lastPrice, 110);
  }
  await h.advance(4000);
  assert.equal(h.reads.length, reads + 2, "a stale ticker needs REST even with fresh candle frames");
  assert.equal(h.engine.at(-1)!.ticker.lastPrice, 101);
  assert.equal(h.view().connectionState, "polling");
  assert.equal(h.view().error, null);
  h.stop();
});

test("unknown source may choose a coherent Bybit chart, but a known Binance plan never changes feeds", async () => {
  const open = hookHarness(); open.setPlan(null); open.bybitOnly(); await open.flush();
  assert.equal(open.view().exchange, "bybit");
  assert.equal(open.view().setupState, "missing");
  assert.equal(open.sockets.length, 0);
  assert.equal(open.engine.at(-1)?.exchange, "Bybit");
  open.stop();
  const pinned = hookHarness(); pinned.bybitOnly(); await pinned.flush();
  assert.equal(pinned.view().analysis, null);
  assert.equal(pinned.view().lastUpdated, null);
  assert.equal(pinned.view().connectionState, "delayed");
  assert.ok(pinned.view().error);
  assert.ok(pinned.reads.every((read) => read.exchange === "binance"));
  pinned.stop();
});
