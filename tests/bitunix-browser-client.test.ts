import assert from "node:assert/strict";
import test from "node:test";
import { bitunixBrowserMarketData as market } from "@/infrastructure/market-data/bitunix-browser-client";
import { ReadFailure } from "@/shared/lib/read-failure";

const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const busy = (after: string) => new Response(null, { status: 429, headers: { "Retry-After": after } });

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
