import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as limits from "@/core/application/rate-limit/fixed-window";
import * as symbols from "@/core/domain/market/symbol";
import * as candles from "@/core/domain/market/candles";
import * as timeframes from "@/core/domain/market/timeframe";

const route = ts.transpileModule(readFileSync("src/app/api/market/bitunix/route.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const ticker = { symbol: "CFXUSDT", lastPrice: 7 };
const closed = { time: 900, close: 6 };
const live = { time: 1800, open: 7, high: 8, low: 6.5, close: 7, volume: 50 };
const snapshot = "&timeframe=15m&includeTicker=1";

function setup(failure?: "candles" | "ticker" | "empty" | "onlyLive", current = live, previous = closed) {
  const signals: AbortSignal[] = [];
  const priority: boolean[] = [];
  async function tickerRead(symbol: string, signal: AbortSignal, foreground: boolean) {
    priority.push(foreground);
    signals.push(signal);
    assert.equal(symbol, ticker.symbol);
    if (failure === "ticker") throw new Error("ticker failed");
    return ticker;
  }
  const dependencies: Record<string, unknown> = {
    "@/core/application/rate-limit/fixed-window": limits,
    "@/core/domain/market/symbol": symbols,
    "@/core/domain/market/timeframe": timeframes,
    "@/core/domain/market/candles": candles,
    "@/infrastructure/market-data/bitunix-client": {
      async fetchBitunixChartKlines({ signal }: { signal: AbortSignal }) {
        signals.push(signal);
        if (failure === "candles") throw new Error("candles failed");
        return failure === "empty" || failure === "onlyLive" ? [] : [previous];
      },
      fetchBitunixChartTicker: (symbol: string, signal: AbortSignal) => tickerRead(symbol, signal, true),
      bitunixMarketData: {
        fetchTicker24h: (symbol: string, signal: AbortSignal) => tickerRead(symbol, signal, false),
      },
    },
    "@/infrastructure/market-data/bitunix-live-candle": {
      readBitunixLiveCandle: async () => failure === "empty" ? undefined : current,
    },
    "@/shared/server/http": {
      getRequestIp: () => "127.0.0.1",
      tooManyRequests: () => new Response(null, { status: 429 }),
    },
  };
  const exports: { GET?: (r: Request) => Promise<Response> } = {};
  runInNewContext(route, {
    exports, URL, Response, AbortSignal, Date: { now: () => 1_801_000 },
    require: (name: string) => dependencies[name],
  });
  const get = (query: string) => exports.GET!(new Request("https://example.test/api/market/bitunix?symbol=CFXUSDT" + query));
  return { get, signals, priority };
}

test("chart snapshot starts both reads together with one deadline and merges the live bar", async () => {
  const { get, signals } = setup();
  const request = get(snapshot);
  assert.equal(signals.length, 2);
  assert.ok(signals[0] instanceof AbortSignal);
  assert.equal(signals[0], signals[1]);
  const result = await request;
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { candles: [closed, live], ticker });
});

test("only a foreground snapshot promotes the ticker over queued scanner work", async () => {
  const { get, priority } = setup();
  for (const query of [snapshot, snapshot + "&startTime=900000", ""]) {
    assert.equal((await get(query)).status, 200);
  }
  assert.deepEqual(priority, [true, false, false]);
});

test("standalone candles and ticker retain their shapes and share the 55-request quota with snapshots", async () => {
  const { get, signals } = setup();
  assert.deepEqual(await (await get("&timeframe=15m")).json(), [closed, live]);
  assert.deepEqual(await (await get("")).json(), ticker);
  assert.equal(signals.length, 2);
  for (let i = 0; i < 53; i++) assert.equal((await get(snapshot)).status, 200);
  assert.equal((await get(snapshot)).status, 429);
  assert.equal(signals.length, 108);
});

test("snapshot requires a valid timeframe and never returns partial data", async () => {
  const { get, signals } = setup();
  assert.equal((await get("&includeTicker=1")).status, 400);
  assert.equal((await get("&timeframe=5m&includeTicker=1")).status, 400);
  assert.equal(signals.length, 0);
  for (const failure of ["ticker", "candles", "empty", "onlyLive"] as const) {
    const result = await setup(failure).get(snapshot);
    assert.equal(result.status, 503);
    assert.equal(result.headers.get("cache-control"), "no-store");
    assert.deepEqual(await result.json(), { error: "Bitunix market data unavailable" });
  }
});

test("a gap on the live chart requires the exact preceding close without widening the traded range", async () => {
  for (const bar of [{ ...live, open: 6 }, { ...live, open: 6, high: 5.9, low: 5.7, close: 5.8 }]) {
    const { get } = setup(undefined, bar);
    assert.deepEqual((await (await get(snapshot)).json()).candles, [closed, bar]);
  }
  const gap = { ...live, open: 6 };
  for (const previous of [{ ...closed, close: 5.99 }, { ...closed, time: 0 }]) {
    const { get } = setup(undefined, gap, previous);
    assert.deepEqual((await (await get(snapshot)).json()).candles, [previous]);
  }
  const { get } = setup(undefined, { ...gap, close: 9 });
  assert.deepEqual((await (await get(snapshot)).json()).candles, [closed]);
  const onlyLive = setup(undefined, gap);
  assert.equal((await onlyLive.get(snapshot + "&startTime=1800000")).status, 503);
});
