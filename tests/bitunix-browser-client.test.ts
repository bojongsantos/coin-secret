import assert from "node:assert/strict";
import test from "node:test";
import { bitunixBrowserMarketData as market } from "@/infrastructure/market-data/bitunix-browser-client";
import { ReadFailure } from "@/shared/lib/read-failure";
import { loadMarketSnapshot } from "@/core/application/market-data/source-selection";
import { recoverLiveSnapshot } from "@/core/application/market-data/live-recovery";

const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const busy = (after: string) => new Response(null, { status: 429, headers: { "Retry-After": after } });

test("Bitunix initial load and live updates each take one request per chart and keep time bounds", async t => {
  const calls: URL[] = [];
  const symbol = "CFXUSDT";
  const candles = [900, 1800].map(time => ({ time, open: 15, low: 14, high: 18, close: 18, volume: 1 }));
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(new URL(url, "https://example.test"));
    return Response.json({ candles, ticker: { symbol, lastPrice: 18 } });
  });
  const source = { marketData: market, exchange: "bitunix" as const };
  const first = await loadMarketSnapshot([source], { symbol, timeframe: "15m", limit: 200 }, "bitunix");
  assert.equal(first.ticker.lastPrice, 18);
  assert.equal(calls.length, 1);
  const latest = await recoverLiveSnapshot(market, symbol, "15m", 900, 1803);
  assert.deepEqual(latest.candles, candles);
  assert.equal(latest.ticker.symbol, symbol);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get("limit"), "200");
  assert.deepEqual(Object.fromEntries(calls[1].searchParams), {
    symbol, timeframe: "15m", limit: "2", startTime: "900000", endTime: "2699999", includeTicker: "1",
  });
});

test("Bitunix never accepts a mixed symbol, partial response or gapped chart as fresh", async t => {
  const results = [
    { candles: [], ticker: { symbol: "BTCUSDT", lastPrice: 100 } },
    { candles: [] },
    { candles: [{ time: 900 }, { time: 2700 }], ticker: { symbol: "CFXUSDT", lastPrice: 18 } },
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(results.shift()));
  const read = () => recoverLiveSnapshot(market, "CFXUSDT", "15m", 900, 2701);
  await assert.rejects(read, /Invalid Bitunix/);
  await assert.rejects(read, /Invalid Bitunix/);
  await assert.rejects(read, /missing candle/);
});

test("Bitunix chart and ticker requests share Retry-After and resume one at a time", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 100_000 });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (calls.length === 1) return busy("5");
    return Response.json(url.includes("timeframe") ? [{ close: 18 }] : { lastPrice: 19 });
  });
  const candles = market.fetchKlines({ symbol: "ARUSDT", timeframe: "15m" });
  await flush();
  const ticker = market.fetchTicker24h("ARUSDT");
  t.mock.timers.tick(4_999);
  await flush();
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1]);
  assert.equal((await candles)[0].close, 18);
  t.mock.timers.tick(125);
  assert.equal((await ticker).lastPrice, 19);
  assert.equal(calls.length, 3);
});

test("changing charts cancels the old retry but preserves the quota reset for the next symbol", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 200_000 });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return calls.length === 1 ? busy(new Date(203_000).toUTCString()) : Response.json({ lastPrice: 2 });
  });
  const controller = new AbortController();
  const first = market.fetchTicker24h("BTCUSDT", controller.signal);
  await flush();
  controller.abort();
  await assert.rejects(first, { name: "AbortError" });
  const next = market.fetchTicker24h("ETHUSDT");
  assert.equal(calls.length, 1);
  t.mock.timers.tick(3000);
  assert.equal((await next).lastPrice, 2);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /ETHUSDT/);
});

test("a second 429 ends the read, with no immediate retry during a long cooldown", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 300_000 });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => ++calls === 1 ? busy("1") : busy("60"));
  const first = market.fetchTicker24h("BTCUSDT");
  await flush();
  t.mock.timers.tick(1000);
  await assert.rejects(first, { name: "ReadFailure", retryAfterMs: 60_000 });
  await assert.rejects(market.fetchTicker24h("BTCUSDT"), ReadFailure);
  assert.equal(calls, 2);
});

test("ordinary Bitunix API errors are returned to the chart without internal retries", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 400_000 });
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  await assert.rejects(market.fetchTicker24h("BTCUSDT"), ReadFailure);
  assert.equal(fetchMock.mock.callCount(), 1);
});
