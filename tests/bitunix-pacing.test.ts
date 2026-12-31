import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { bitunixMarketData, fetchBitunixChartKlines, fetchBitunixChartTicker } from "@/infrastructure/market-data/bitunix-client";
import { createBitunixPacer } from "@/infrastructure/market-data/bitunix-pacer";

const epoch = Date.UTC(2026, 11, 14, 12);

function mockClock(t: TestContext) {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: epoch });
  t.mock.method(performance, "now", () => Date.now() - epoch);
}

test("cancelled chart pages leave the very next slot available, never bypassing the pacing clock", async t => {
  mockClock(t);
  const wait = createBitunixPacer();
  const controller = new AbortController();
  await wait(false);
  const cancelled = Array.from({ length: 5 }, () =>
    assert.rejects(wait(true, controller.signal), { name: "AbortError" }));
  t.mock.timers.tick(60);
  controller.abort();
  await Promise.all(cancelled);
  await assert.rejects(wait(true, controller.signal), { name: "AbortError" });
  let started = false;
  const next = wait(true).then(() => { started = true; });
  t.mock.timers.tick(64);
  await Promise.resolve();
  assert.equal(started, false);
  t.mock.timers.tick(1);
  await next;
  assert.equal(Date.now() - epoch, 125);
});

test("a delayed timer cannot release an accumulated burst of REST requests", async t => {
  mockClock(t);
  const wait = createBitunixPacer();
  await wait(true);
  const started: number[] = [];
  const queue = [true, false, true].map(chart => wait(chart).then(() => started.push(Date.now() - epoch)));
  t.mock.timers.tick(1_000);
  await Promise.resolve();
  assert.deepEqual(started, [1_000]);
  t.mock.timers.tick(125);
  await Promise.resolve();
  t.mock.timers.tick(125);
  await Promise.all(queue);
  assert.deepEqual(started, [1_000, 1_125, 1_250]);
});

test("chart pages and ticker can pass a scanner backlog without starving it or reordering either queue", async t => {
  mockClock(t);
  const starts: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const params = new URL(url).searchParams;
    const symbol = params.get("symbols");
    starts.push(`${Date.now() - epoch}:${symbol ?? "page"}`);
    const data = symbol
      ? [{ symbol, open: 2, high: 4, low: 1, lastPrice: 3, quoteVol: 500, baseVol: 100 }]
      : Array.from({ length: Number(params.get("limit")) }, (_, i) => ({
        time: Number(params.get("endTime")) - (i + 1) * 900_000, open: 2, high: 4, low: 1, close: 3, baseVol: 100,
      }));
    return Response.json({ code: 0, data });
  });
  const scans = ["BTCUSDT", "ETHUSDT", "ADAUSDT", "SOLUSDT"].map(symbol => bitunixMarketData.fetchTicker24h(symbol));
  const chart = fetchBitunixChartKlines({ symbol: "PEPEUSDT", timeframe: "15m", limit: 1_000 });
  const ticker = fetchBitunixChartTicker("PEPEUSDT");
  await Promise.resolve();
  for (let i = 1; i < 10; i++) {
    t.mock.timers.tick(125);
    await Promise.resolve();
  }
  await Promise.all(scans);
  assert.deepEqual(starts, [
    "0:BTCUSDT", "125:page", "250:page", "375:ETHUSDT", "500:page",
    "625:page", "750:ADAUSDT", "875:page", "1000:1000PEPEUSDT", "1125:SOLUSDT",
  ]);
  assert.equal((await chart).length, 1_000);
  assert.equal((await ticker).lastPrice, 0.003);
});
