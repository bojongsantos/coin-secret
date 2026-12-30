import assert from "node:assert/strict";
import test from "node:test";
import type { KlineQuery } from "@/core/application/ports/market-data-port";
import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import { bitunixMarketData, fetchBitunixKlines, fetchBitunixMinutes, fetchBitunixUsdtSymbols } from "@/infrastructure/market-data/bitunix-client";
import { orderLevels } from "@/core/domain/analysis/supply-demand";
import { prepareBitunixSignals } from "@/infrastructure/market-data/bitunix-signal-preparation";

const end = Date.UTC(2026, 11, 14, 12) / 1000;
const rows = (count: number, until: number, step = 60_000) => Array.from({ length: count }, (_, i) => ({
  time: until - (i + 1) * step, open: "102", high: "106", low: "99", close: "104", baseVol: "5",
}));

test("4H Bitunix verification pages closed last-price minutes and reuses the growing tail", async t => {
  t.mock.method(Date, "now", () => end * 1000);
  const pages: URL[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    pages.push(url);
    const p = url.searchParams;
    const data = rows(Number(p.get("limit")), Number(p.get("endTime")));
    return Response.json({ code: 0, data });
  });
  const start = end - 14_400;
  const symbol = "PEPEUSDT";
  const bars = await fetchBitunixMinutes(symbol, start, end);
  assert.equal(bars.length, 240);
  assert.deepEqual(bars[0], { time: start, open: 0.102, high: 0.106, low: 0.099, close: 0.104, volume: 5000 });
  assert.equal(bars.at(-1)?.time, end - 60);
  assert.deepEqual(pages.map(p => p.searchParams.get("endTime")), [String(end * 1000), String((end - 12_000) * 1000)]);
  for (const url of pages) {
    assert.equal(url.pathname, "/api/v1/futures/market/kline");
    assert.equal(url.searchParams.get("type"), "LAST_PRICE");
    assert.equal(url.searchParams.get("interval"), "1m");
    assert.equal(url.searchParams.get("symbol"), "1000PEPEUSDT");
  }
  assert.deepEqual(await fetchBitunixMinutes(symbol, start, end - 60), bars.slice(0, -1));
  const earlier = await fetchBitunixMinutes("BTCUSDT", start, end - 60);
  const full = await fetchBitunixMinutes("BTCUSDT", start, end);
  assert.deepEqual(full.slice(0, -1), earlier);
  assert.equal(full.at(-1)?.time, end - 60);
  assert.deepEqual(pages.map(url => url.searchParams.get("limit")), ["200", "40", "200", "39", "1"]);
  await assert.rejects(fetchBitunixMinutes(symbol, start, end, AbortSignal.abort()), { name: "AbortError" });
  for (const [a, b] of [[start - 60, end], [start + 1, end], [end, start], [end, end + 60]]) {
    await assert.rejects(fetchBitunixMinutes(symbol, a, b), /Invalid minute window/);
  }
  assert.equal(pages.length, 5);
});

test("a corrupt candle cannot poison a later minute or scanner retry", async t => {
  t.mock.method(Date, "now", () => end * 1000);
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const p = new URL(input).searchParams;
    const data = rows(3, end * 1000, p.get("interval") === "1m" ? 60_000 : 900_000);
    if (++calls % 2 === 1) data[1].high = "101";
    return Response.json({ code: 0, data });
  });
  const symbol = "SOLUSDT";
  assert.deepEqual(await fetchBitunixMinutes(symbol, end - 180, end), []);
  assert.equal((await fetchBitunixMinutes(symbol, end - 180, end)).length, 3);
  const query = { symbol, timeframe: "15m" as const, limit: 3 };
  await fetchBitunixKlines(query);
  assert.equal((await fetchBitunixKlines(query))[1].high, 106);
  await fetchBitunixKlines(query);
  assert.equal(calls, 4);
});

const catalog = (symbols: string[]) => Response.json({
  code: 0, data: symbols.map(symbol => ({ symbol, quote: "USDT", symbolStatus: "OPEN" })),
});
const symbols = ["BTCUSDT", "ETHUSDT"];

test("coalesced preparation isolates a failed window, retries it, then clears the hold on recovery", async t => {
  t.mock.method(Date, "now", () => end * 1000);
  let catalogs = 0;
  t.mock.method(globalThis, "fetch", async () => { catalogs++; return catalog(symbols); });
  t.mock.method(console, "warn", () => {});
  const calls: string[] = [];
  let repaired = false;
  t.mock.method(bitunixMarketData, "fetchKlines", async ({ symbol, timeframe, limit = 0 }: KlineQuery) => {
    calls.push(symbol + timeframe);
    const step = TIMEFRAME_SECONDS[timeframe];
    const bars = Array.from({ length: limit }, (_, i) => ({
      time: end - (limit - i) * step, open: 102, high: 106, low: 99, close: 104, volume: 1,
    }));
    if (!repaired && symbol === "BTCUSDT" && timeframe === "1H") bars[2].time += step;
    return bars;
  });
  const input = [...symbols, "OLDUSDT"];
  const [first, shared] = await Promise.all([prepareBitunixSignals(input), prepareBitunixSignals(input)]);
  assert.equal(catalogs, 1);
  assert.equal(first, shared);
  assert.deepEqual([...first], ["OLDUSDT"]);
  assert.equal(calls.length, 7);
  assert.equal(calls.filter(key => key === "BTCUSDT1H").length, 2);
  assert.equal(bitunixMarketData.unavailableWindow?.("BTCUSDT", "1H"), true);
  assert.equal(bitunixMarketData.unavailableWindow?.("BTCUSDT", "15m"), false);
  assert.equal(bitunixMarketData.supportsFourHourScan, true);
  repaired = true;
  await prepareBitunixSignals(input);
  assert.equal(catalogs, 2);
  assert.equal(bitunixMarketData.unavailableWindow?.("BTCUSDT", "1H"), false);
});

test("an incomplete catalog or widespread history failure prevents an empty replacement snapshot", async t => {
  let complete = false;
  t.mock.method(globalThis, "fetch", async () => catalog(complete ? symbols : ["BTCUSDT"]));
  t.mock.method(console, "warn", () => {});
  const reads = t.mock.method(bitunixMarketData, "fetchKlines", async () => []);
  await assert.rejects(prepareBitunixSignals(symbols), /catalog is incomplete/);
  assert.equal(reads.mock.callCount(), 0);
  complete = true;
  await assert.rejects(prepareBitunixSignals(symbols), /primary history incomplete/);
  assert.equal(reads.mock.callCount(), 4);
});

test("new orders respect Bitunix contract precision, mapped multipliers and strict risk geometry", async t => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ code: 0, data: [
    { symbol: "ADAUSDT", quote: "USDT", symbolStatus: "OPEN", quotePrecision: 4 },
    { symbol: "1000PEPEUSDT", quote: "USDT", symbolStatus: "OPEN", quotePrecision: 6 },
  ] }));
  await fetchBitunixUsdtSymbols();
  assert.equal(bitunixMarketData.orderPriceDecimals?.("PEPEUSDT"), 9);
  const decimals = bitunixMarketData.orderPriceDecimals?.("ADAUSDT");
  assert.equal(decimals, 4);
  assert.deepEqual(orderLevels("short", 0.1206, 0.122823, decimals),
    { direction: "short", entry: 0.1206, stopLoss: 0.1229, target1: 0.1183, target2: 0.1160 });
  assert.deepEqual(orderLevels("long", 100, 98.9999, 1),
    { direction: "long", entry: 100, stopLoss: 98.9, target1: 101.1, target2: 102.2 });
  assert.equal(orderLevels("short", 100, 150.1, 1), null);
  assert.equal(orderLevels("long", 100, 100, 2), null);
});

test("Bitunix accepts a carried close across a gap without widening traded prices or reloading the full tape", async t => {
  t.mock.method(Date, "now", () => end * 1000 + 120_000);
  const limits: number[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const p = new URL(input).searchParams;
    const until = Number(p.get("endTime"));
    const count = Number(p.get("limit"));
    limits.push(count);
    const data = rows(count, until, 900_000);
    if (limits.length === 1) {
      assert.equal(until, end * 1000);
      Object.assign(data[2], { close: "48140.6", high: "48200" });
      Object.assign(data[1], { open: "48140.6", low: "48144.9", high: "48228", close: "48176.8" });
      Object.assign(data[0], { open: "48176.8", low: "48100", high: "48173", close: "48150" });
    } else assert.equal(until, (end - 3 * 900) * 1000);
    return Response.json({ code: 0, data });
  });
  const q = { symbol: "BTCUSDT", timeframe: "15m" as const, limit: 3 };
  const tape = await fetchBitunixKlines(q);
  assert.equal(tape[1].low, 48144.9);
  assert.equal(tape[2].high, 48173);
  assert.deepEqual(await fetchBitunixKlines(q), tape);
  assert.deepEqual((await fetchBitunixKlines({ ...q, limit: 5 })).slice(-3), tape);
  assert.deepEqual(limits, [3, 2]);
});
