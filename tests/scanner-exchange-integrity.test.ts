import test from "node:test";
import assert from "node:assert/strict";
import type { ActiveSetup, ActiveSetupPort } from "@/core/application/ports/active-setup-port";
import type { MarketDataPort, MarketDataSource } from "@/core/application/ports/market-data-port";
import { runSdScan, validLimitSide } from "@/core/application/scanner/supply-demand-scan-service";
import { runScanner, scannerFromBoard } from "@/core/application/scanner/scanner-service";
import type { Candle, MarketTicker } from "@/core/domain/models";

function tape(seed = 26, count = 400): Candle[] {
  let price = 100;
  let rng = seed;
  const next = () => { rng = (rng * 1103515245 + 12345) % 2147483648; return rng / 2147483648; };
  return Array.from({ length: count }, (_, index) => {
    const open = price;
    price = Math.max(1, price + (index % 17 === 0 ? (next() - 0.5) * 12 : (next() - 0.5) * 1.2));
    return { time: 1_700_000_000 + index * 900, open, high: Math.max(open, price) + next() * 0.4,
      low: Math.min(open, price) - next() * 0.4, close: price, volume: 50 + next() * 50 };
  });
}
const candles = tape();
const ticker = (lastPrice: number): MarketTicker => ({ symbol: "BTCUSDT", lastPrice, priceChange: 1,
  priceChangePercent: 1, quoteVolume: 100, volume: 1, highPrice: lastPrice, lowPrice: lastPrice });
function source(exchange: "binance" | "bybit" | "bitunix", price: number, fail?: "batch" | "candles" | "hourly", history = candles) {
  const reads: string[] = [];
  const marketData: MarketDataPort = {
    fetchKlines: async (query) => {
      reads.push(query.timeframe);
      if (fail === "candles" || fail === "hourly" && query.timeframe === "1H") throw new Error("venue unavailable");
      return history;
    },
    fetchTickers24h: async () => {
      if (fail === "batch") throw new Error("venue batch unavailable");
      return [ticker(price)];
    },
    fetchTicker24h: async () => ticker(price),
  };
  return { exchange, marketData, reads };
}
function gateway(sources: readonly MarketDataSource[]): MarketDataPort {
  return { sources, fetchKlines: async () => { throw new Error("mixed gateway must not be read"); },
    fetchTicker24h: async () => { throw new Error("mixed gateway must not be read"); },
    fetchTickers24h: async () => { throw new Error("mixed gateway must not be read"); } };
}
function store(initial: ActiveSetup[] = []) {
  const writes: ActiveSetup[] = [];
  const activeSetups: ActiveSetupPort = { loadActive: async () => initial, loadRetiredZones: async () => [],
    persist: async (setups) => { writes.push(...setups); } };
  return { activeSetups, writes };
}

test("new scanner fallback selects one exchange for ticker, every timeframe and the committed plan", async () => {
  const binance = source("binance", 100, "candles");
  const bybit = source("bybit", 200, undefined, tape(2, 274));
  const persisted = store();
  const result = await runSdScan(gateway([binance, bybit]), ["BTCUSDT"], persisted);
  const published = [...result.demand, ...result.supply][0];
  assert.ok(published);
  assert.equal(published.exchange, "bybit");
  assert.equal(result.market[0].exchange, "bybit");
  assert.equal(result.market[0].price, 200);
  assert.ok(persisted.writes.every((setup) => setup.exchange === "bybit"));
  assert.deepEqual(binance.reads, ["15m"]);
  assert.deepEqual(bybit.reads, ["15m", "1H"]);
});

test("a failed batch is not retried for every fresh symbol, and hourly failures do not mix sources", async () => {
  const failedBatch = source("binance", 100, "batch");
  const bybit = source("bybit", 200, "hourly");
  const result = await runSdScan(gateway([failedBatch, bybit]), ["BTCUSDT"]);
  assert.equal(result.market[0].exchange, "bybit");
  assert.deepEqual(failedBatch.reads, []);
  assert.deepEqual(bybit.reads, ["15m", "1H"]);
  assert.equal(result.errors.length, 1);
  assert.ok([...result.demand, ...result.supply].every((hit) => hit.exchange === "bybit"));
});

test("published source remains pinned even when a different exchange is healthy", async () => {
  const bybit = source("bybit", 200);
  const first = await runSdScan(gateway([bybit]), ["BTCUSDT"]);
  const original = [...first.demand, ...first.supply][0];
  assert.ok(original);
  const persisted = store([{ ...original }]);
  const binance = source("binance", 100);
  bybit.reads.length = 0;
  const result = await runSdScan(gateway([binance, bybit]), ["BTCUSDT"], persisted);
  assert.deepEqual(binance.reads, []);
  assert.ok(bybit.reads.length > 0);
  assert.equal(result.market[0].price, 200);
  const hit = [...result.demand, ...result.supply][0];
  assert.ok(hit);
  assert.equal(hit.exchange, "bybit");
  assert.equal(hit.entry, original.entry);
  assert.equal(hit.stopLoss, original.stopLoss);

  const unavailable = source("bybit", 200, "candles");
  const failure = await runSdScan(gateway([binance, unavailable]), ["BTCUSDT"], persisted);
  assert.equal(failure.demand.length + failure.supply.length, 1);
  assert.equal([...failure.demand, ...failure.supply][0].verificationPending, true);
  assert.match(failure.errors[0], /bybit market data unavailable/);
  assert.deepEqual(binance.reads, []);
  assert.equal(persisted.writes.length, 0);
});

test("legacy unknown source preserves levels and stored status without inventing a venue or lifecycle outcome", async () => {
  const binance = source("binance", 100);
  const first = await runSdScan(gateway([binance]), ["BTCUSDT"]);
  const original = [...first.demand, ...first.supply][0];
  assert.ok(original);
  const legacy = { ...original, exchange: null, status: "Limit Order", stopLoss: 99_999 };
  const persisted = store([legacy]);
  const result = await runSdScan(gateway([binance]), ["BTCUSDT"], persisted);
  const hit = [...result.demand, ...result.supply][0];
  assert.equal(hit.exchange, null);
  assert.equal(hit.status, "Limit Order");
  assert.equal(hit.entry, original.entry);
  assert.equal(hit.stopLoss, 99_999);
  assert.equal(result.market[0].exchange, "binance", "chart price provenance is separate from unknown plan provenance");
  assert.equal(persisted.writes.length, 0);
});

test("finishing a legacy Binance setup does not publish another Binance plan during a Bitunix rollout", async () => {
  const binance = source("binance", 100);
  const first = await runSdScan(gateway([binance]), ["BTCUSDT"]);
  const original = [...first.demand, ...first.supply][0];
  assert.ok(original);
  const last = candles.at(-1)!;
  const price = original.direction === "long" ? original.stopLoss / 2 : original.stopLoss * 2;
  const closing = { ...last, time: last.time + 900, open: price, close: price, low: price, high: price };
  const legacy = { ...source("binance", price, undefined, [...candles, closing]), pinnedOnly: true };
  const bitunix = source("bitunix", 200);
  const persisted = store([{ ...original, status: "Filled" }]);
  const result = await runSdScan(gateway([bitunix, legacy]), ["BTCUSDT"], persisted);
  assert.equal(result.demand.length + result.supply.length, 0);
  assert.deepEqual(bitunix.reads, ["15m"]);
  assert.equal(persisted.writes.length, 1);
  assert.equal(persisted.writes[0].exchange, "binance");
  assert.notEqual(persisted.writes[0].status, "Filled");
});

for (const [name, scan] of [["signals", runSdScan], ["opportunities", runScanner]] as const) {
  test(`${name}: an unused slow secondary batch cannot delay a healthy primary`, async () => {
    const binance = source("binance", 100);
    const bybit = source("bybit", 200);
    let release!: (value: MarketTicker[]) => void;
    let secondaryBatches = 0;
    const stalled = new Promise<MarketTicker[]>((resolve) => { release = resolve; });
    bybit.marketData.fetchTickers24h = () => { secondaryBatches++; return stalled; };
    let finished = false;
    const pending = scan(gateway([binance, bybit]), ["BTCUSDT"]).then((result) => { finished = true; return result; });
    await new Promise<void>((resolve) => setImmediate(resolve));
    const completedWithoutSecondary = finished;
    release([ticker(200)]);
    const result = await pending;
    assert.equal(completedWithoutSecondary, true);
    assert.equal(secondaryBatches, 0);
    assert.deepEqual(bybit.reads, []);
    assert.deepEqual(result.errors, []);
  });

  test(`${name}: a failed primary batch is shared once and never creates 193 failed read pairs`, async () => {
    const binance = source("binance", 100);
    const bybit = source("bybit", 200);
    let primaryBatches = 0;
    let alternateBatches = 0;
    let individualReads = 0;
    binance.marketData.fetchTickers24h = async () => { primaryBatches++; throw new Error("blocked"); };
    bybit.marketData.fetchTickers24h = async (symbols) => {
      alternateBatches++;
      return symbols.map((symbol) => ({ ...ticker(200), symbol }));
    };
    binance.marketData.fetchTicker24h = bybit.marketData.fetchTicker24h = async () => { individualReads++; throw new Error("batch should be reused"); };
    const symbols = Array.from({ length: 193 }, (_, index) => `COIN${index}USDT`);
    const result = await scan(gateway([binance, bybit]), symbols);
    assert.equal(primaryBatches, 1);
    assert.equal(alternateBatches, 1);
    assert.equal(individualReads, 0);
    assert.deepEqual(binance.reads, []);
    assert.deepEqual(result.errors, []);
  });
}

test("an unreadable published base is unavailable without retiring or substituting another plan", async () => {
  const binance = source("binance", 100);
  const first = await runSdScan(gateway([binance]), ["BTCUSDT"]);
  const original = [...first.demand, ...first.supply][0];
  assert.ok(original, "this market must offer an alternative plan if the held one were silently dropped");
  const held = { ...original, exchange: "binance" as const, zoneBaseTime: 1_600_000_000 };
  const persisted = store([held]);
  const result = await runSdScan(gateway([binance]), ["BTCUSDT"], persisted);
  assert.equal(result.demand.length + result.supply.length, 1);
  assert.equal([...result.demand, ...result.supply][0].verificationPending, true);
  assert.deepEqual(result.errors, ["BTCUSDT: Published setup history incomplete"]);
  assert.equal(persisted.writes.length, 0);
  assert.equal(held.zoneBaseTime, 1_600_000_000);
  assert.equal(held.status, original.status);
});

test("only a successful fenced archive frees an ambiguous Bitunix limit, with replacement deferred one sweep", async (t) => {
  const end = 1_800_000_000;
  t.mock.timers.enable({ apis: ["Date"], now: end * 1000 });
  const history = tape(2, 274).map((bar, i, all) => ({ ...bar, time: end - (all.length - i) * 900 }));
  const publication = { ...history[1], open: 101, high: 102, low: 99, close: 101 };
  history[1] = publication;
  history[2] = { ...history[2], open: 88, high: 89, low: 87, close: 88 };
  const minutes = Array.from({ length: 15 }, (_, i) => ({ ...publication, time: publication.time + i * 60 }));
  const limit: ActiveSetup = {
    symbol: "BTCUSDT", timeframe: "15m", direction: "long", entry: 100, stopLoss: 90, target1: 110, target2: 120,
    confidence: 70, zoneTop: 100, zoneBottom: 95, zoneBaseTime: history[0].time,
    status: "Limit Order", exchange: "bitunix", publishedAt: publication.time + 30,
  };
  const feed = source("bitunix", history.at(-1)!.close, undefined, history);
  feed.marketData.fetchMinutes = async () => minutes;
  const market = gateway([feed]);
  const unlocked = store();
  await runSdScan(market, [limit.symbol], unlocked);
  assert.ok(unlocked.writes.some(row => row.timeframe === "15m"), "the same tape offers a new plan when unlocked");

  for (const mode of ["archive", "race", "read-only", "filled", "incomplete"] as const) {
    const held = mode === "filled" ? { ...limit, status: "Filled" } : limit;
    const persisted = store([held]);
    const attempts: ActiveSetup[] = [];
    feed.marketData.fetchMinutes = async () => mode === "incomplete" ? minutes.slice(1) : minutes;
    if (mode !== "read-only") persisted.activeSetups.archiveUnresolved = async (plan, signal) => {
      signal.throwIfAborted();
      attempts.push(plan);
      return mode === "archive";
    };
    const board = await runSdScan(market, [limit.symbol], persisted);
    assert.deepEqual(board.errors, [], mode);
    assert.deepEqual(attempts, mode === "archive" || mode === "race" ? [limit] : [], mode);
    assert.deepEqual(persisted.writes.map(row => row.timeframe), ["1H"], mode);
    const rows = [...board.demand, ...board.supply].filter(row => row.timeframe === "15m");
    if (mode === "archive") assert.deepEqual(rows, []);
    else {
      assert.equal(rows.length, 1, mode);
      assert.equal(rows[0].verificationPending, true, mode);
      assert.equal(rows[0].status, held.status, mode);
      assert.equal(rows[0].zoneBaseTime, held.zoneBaseTime, mode);
    }
  }
});

test("a prepared Bitunix feed can publish all three windows and rejects a passed entry", async () => {
  const history = tape(2, 274);
  const feed = source("bitunix", history.at(-1)!.close, undefined, history);
  feed.marketData = { ...feed.marketData, supportsFourHourScan: true };
  const persisted = store();
  const result = await runSdScan(gateway([feed]), ["BTCUSDT"], persisted);
  const hits = [...result.demand, ...result.supply];
  assert.deepEqual(hits.map((hit) => hit.timeframe).sort(), ["15m", "1H", "4H"]);
  assert.ok(hits.every((hit) => hit.lastPrice === history.at(-1)!.close));
  assert.equal(persisted.writes.length, 3);
  assert.equal(result.market.length, 1);
  const crossed = source("bitunix", hits[0].entry, undefined, history);
  const rejected = store();
  await runSdScan(gateway([crossed]), ["BTCUSDT"], rejected);
  assert.deepEqual(rejected.writes, []);
});

test("a missing Bitunix fast window does not suppress eligible sibling timeframes", async () => {
  const history = tape(2, 274);
  const feed = source("bitunix", history.at(-1)!.close, undefined, history);
  feed.marketData = { ...feed.marketData, supportsFourHourScan: true, unavailableWindow: (_, tf) => tf === "15m" };
  const persisted = store();
  const result = await runSdScan(gateway([feed]), ["BTCUSDT"], persisted);
  assert.deepEqual(result.errors, ["BTCUSDT: 15m candles unavailable"]);
  assert.deepEqual(feed.reads, ["1H", "4H"]);
  assert.deepEqual(persisted.writes.map((hit) => hit.timeframe).sort(), ["1H", "4H"]);
});

test("an active legacy plan cannot suppress new Bitunix sibling windows", async () => {
  const original = await runSdScan(gateway([source("binance", 100)]), ["BTCUSDT"]);
  const held = [...original.demand, ...original.supply][0];
  const legacy = { ...source("binance", 100), pinnedOnly: true };
  const history = tape(2, 274);
  const bitunix = source("bitunix", history.at(-1)!.close, undefined, history);
  const persisted = store([{ ...held, confidence: 81 }]);
  const result = await runSdScan(gateway([bitunix, legacy]), ["BTCUSDT"], persisted);
  assert.deepEqual(result.errors, []);
  assert.equal(result.market.length, 1);
  assert.equal(result.market[0].exchange, "bitunix");
  const hits = [...result.demand, ...result.supply];
  assert.equal(hits.length, 2);
  assert.deepEqual(hits.find((hit) => hit.timeframe === held.timeframe)?.lastPrice, 100);
  assert.equal(hits.find((hit) => hit.timeframe !== held.timeframe)?.exchange, "bitunix");
  const fromPublication = scannerFromBoard({ result, stale: false, refreshing: false }, ["BTCUSDT"], true);
  const pinned = fromPublication.opportunities.find(row => row.timeframe === held.timeframe)!;
  assert.deepEqual(pinned.sparkline, candles.slice(held.timeframe === "1H" ? -24 : -96).map(bar => bar.close));
  assert.notDeepEqual(pinned.sparkline, result.market[0].sparkline);
  const slots = store(hits);
  const board = await runScanner(gateway([bitunix, legacy]), ["BTCUSDT"], slots);
  assert.equal(board.opportunities.length, 2);
  for (const hit of hits) {
    const row = board.opportunities.find((opportunity) => opportunity.timeframe === hit.timeframe)!;
    assert.equal(row.pair.price, hit.lastPrice);
    assert.equal(row.entry, hit.entry);
    assert.equal(row.signature, [hit.symbol, hit.timeframe, hit.direction, hit.zoneBaseTime].join("|"));
  }
  const unpublished = await runScanner(gateway([bitunix, legacy]), ["BTCUSDT"], store());
  assert.deepEqual(unpublished.opportunities, []);
});

test("scanner uses the published slots, masks unverified prices and enforces the preview cap", async () => {
  const result = await runSdScan(gateway([source("binance", 100)]), ["BTCUSDT"]);
  const original = [...result.demand, ...result.supply][0];
  assert.ok(original);
  const plan = { ...original, exchange: "bitunix" as const, sparkline24h: undefined, confidence: 48, lastPrice: 101 };
  const pending = { ...plan, timeframe: "4H" as const, lastPrice: undefined, verificationPending: true as const };
  const hits = [{ ...plan, timeframe: "1H" as const }, { ...plan, timeframe: "15m" as const }, pending,
    { ...plan, symbol: "OTHERUSDT", base: "OTHER", confidence: 99 }];
  const board = {
    stale: true, refreshing: true,
    result: { ...result, demand: hits.filter(h => h.direction === "long"), supply: hits.filter(h => h.direction === "short"),
      errors: ["BTCUSDT: 4H candles unavailable", "OTHERUSDT: missing"] },
  };
  const scan = scannerFromBoard(board, ["BTCUSDT"], true);
  assert.equal(scan.total, 3);
  assert.equal(scan.scannedAt, result.scannedAt);
  assert.ok(scan.stale && scan.refreshing);
  assert.equal(new Set(scan.opportunities.map(o => o.signature)).size, 3);
  assert.equal(scan.opportunities[0].pair.price, 101);
  assert.deepEqual(scan.opportunities[0].sparkline, [], "never use a Binance graph with a Bitunix price");
  const last = scan.opportunities[2];
  assert.equal(last.timeframe, "4H");
  assert.ok(last.verificationPending);
  assert.equal(last.status, undefined);
  assert.equal(last.entry, undefined);
  assert.equal(last.pair.price, null);
  assert.equal(last.pair.change24h, null);
  const guest = scannerFromBoard(board, ["BTCUSDT"], false);
  assert.equal(guest.total, 3);
  assert.deepEqual(guest.opportunities, scan.opportunities.slice(0, 2));
  assert.deepEqual(guest.errors, ["BTCUSDT: 4H candles unavailable"]);
});

test("a 15m fetch failure after warmup cannot drop independent 1H or 4H plans", async () => {
  const history = tape(2, 274);
  const feed = source("bitunix", history.at(-1)!.close, undefined, history);
  feed.marketData = {
    ...feed.marketData, supportsFourHourScan: true,
    fetchKlines: async ({ timeframe }) => {
      if (timeframe === "15m") throw new Error("upstream internals");
      return history;
    },
  };
  const persisted = store();
  const result = await runSdScan(gateway([feed]), ["BTCUSDT"], persisted);
  assert.deepEqual(result.errors, ["BTCUSDT: 15m Market data unavailable"]);
  assert.equal(result.market.length, 1);
  assert.deepEqual(persisted.writes.map((hit) => hit.timeframe).sort(), ["1H", "4H"]);
});

test("entry and target 1 are exclusive bounds on both sides", () => {
  const long = { direction: "long", entry: 100, target1: 110 } as const;
  const short = { direction: "short", entry: 100, target1: 90 } as const;
  assert.deepEqual([99, 100, 101, 110, 111].map((p) => validLimitSide(long, p)), [false, false, true, false, false]);
  assert.deepEqual([101, 100, 99, 90, 89].map((p) => validLimitSide(short, p)), [false, false, true, false, false]);
});

test("cold Bitunix startup retains the 4H plan without unprepared reads inside the fence", async () => {
  const history = tape(2, 274);
  const feed = source("bitunix", history.at(-1)!.close, undefined, history);
  feed.marketData = { ...feed.marketData, supportsFourHourScan: false };
  const warm = store();
  await runSdScan(gateway([feed]), ["BTCUSDT"], warm);
  feed.reads.length = 0;
  const held = { ...warm.writes[0], timeframe: "4H" as const };
  const persisted = store([held]);
  const result = await runSdScan(gateway([feed]), ["BTCUSDT"], persisted);
  assert.ok(!feed.reads.includes("4H"));
  const saved = [...result.demand, ...result.supply].find((hit) => hit.timeframe === "4H");
  assert.equal(saved?.verificationPending, true);
  assert.equal(saved?.entry, held.entry);
  assert.ok(persisted.writes.every((hit) => hit.timeframe !== "4H"));
});

test("a limit that crosses during a scan is rejected before committing any new plan", async () => {
  const history = tape(2, 274);
  const first = ticker(history.at(-1)!.close);
  const feed = source("bitunix", first.lastPrice, undefined, history);
  const initial = store();
  await runSdScan(gateway([feed]), ["BTCUSDT"], initial);
  assert.equal(initial.writes.length, 2);
  for (const quote of [initial.writes[0].entry, initial.writes[0].target1, null]) {
    let calls = 0;
    feed.marketData.fetchTickers24h = async () => (++calls === 1 ? [first] : quote ? [ticker(quote)] : []);
    const guarded = store();
    const board = await runSdScan(gateway([feed]), ["BTCUSDT"], guarded);
    assert.equal(calls, 2);
    assert.equal(guarded.writes.length, 0);
    assert.equal(board.demandTotal + board.supplyTotal, 0);
    assert.equal(board.errors.length, quote ? 0 : 1);
  }
});
