import assert from "node:assert/strict";
import test from "node:test";
import { fetchBitunixChartKlines, fetchBitunixKlines } from "@/infrastructure/market-data/bitunix-client";
import { isCompleteCandleWindow } from "@/core/domain/market/candles";

const end = Date.UTC(2026, 11, 14, 12);
const step = 900_000;
const query = { symbol: "OPENUSDT", timeframe: "15m" as const, limit: 1_000 };

function page(input: string) {
  const params = new URL(input).searchParams;
  const before = Number(params.get("endTime"));
  const size = Number(params.get("limit"));
  const ms = params.get("interval") === "4h" ? step * 16 : params.get("interval") === "1h" ? step * 4 : step;
  const data = Array.from({ length: size }, (_, i) => {
    const time = before - (i + 1) * ms;
    const close = 100 + (time / ms) % 8;
    return { time, open: close - 1, high: close + 2, low: close - 2, close, baseVol: 5 };
  });
  return { params, before, size, data };
}

test("the chart queues five paced pages before the first finishes and matches the cursor walk", { timeout: 10_000 }, async t => {
  t.mock.method(Date, "now", () => end);
  const pages: number[] = [];
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const { before, size, params, data } = page(input);
    assert.equal(params.get("type"), "LAST_PRICE");
    assert.equal(size, 200);
    pages.push(before);
    if (pages.length === 1) await first;
    if (pages.length === 5) release();
    return Response.json({ code: 0, data });
  });
  const fast = await fetchBitunixChartKlines(query);
  assert.deepEqual(pages, [0, 200, 400, 600, 800].map(offset => end - offset * step));
  const cursor = await fetchBitunixKlines({ ...query, endTime: end - 1 });
  assert.deepEqual(fast, cursor);
  assert.ok(isCompleteCandleWindow(fast, 1000, step / 1000, end / 1000));
  assert.deepEqual(await fetchBitunixChartKlines(query), fast);
  assert.equal(pages.length, 10, "a warm read uses the validated cache");
});

test("parallel extension keeps all 300 scanner bars, mapped prices, volumes and rollover", async t => {
  let now = end;
  t.mock.method(Date, "now", () => now);
  const sizes: number[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const { params, size, data } = page(input);
    assert.equal(params.get("symbol"), "1000PEPEUSDT");
    sizes.push(size);
    return Response.json({ code: 0, data });
  });
  const q = { ...query, symbol: "PEPEUSDT", timeframe: "1H" as const };
  const recent = await fetchBitunixKlines({ ...q, limit: 300 });
  const full = await fetchBitunixChartKlines(q);
  assert.deepEqual(sizes, [200, 100, 200, 200, 200, 100]);
  assert.deepEqual(full.slice(-300), recent);
  assert.ok(isCompleteCandleWindow(full, 1000, 3600, end / 1000));
  assert.equal(full[0].volume, 5000);
  assert.equal(full[0].close, (100 + (full[0].time / 3600) % 8) / 1000);
  now += step * 4;
  const rolled = await fetchBitunixChartKlines(q);
  assert.deepEqual(rolled.slice(0, -1), full.slice(1));
  assert.equal(rolled.at(-1)!.time, end / 1000);
  assert.equal(sizes.at(-1), 2);
});

test("only the defective page is retried when a duplicate replaces a candle", async t => {
  t.mock.method(Date, "now", () => end);
  const ends: number[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const { before, data } = page(input);
    ends.push(before);
    if (ends.length === 1) data[7] = data[8];
    return Response.json({ code: 0, data });
  });
  const result = await fetchBitunixChartKlines({ ...query, symbol: "MANAUSDT", limit: 300 });
  assert.deepEqual(ends, [end, end - 200 * step, end]);
  assert.ok(isCompleteCandleWindow(result, 300, 900, end / 1000));
});

test("an empty middle page cannot pass as a short listing or be cached", async t => {
  t.mock.method(Date, "now", () => end);
  let missing = true;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const { before, data } = page(input);
    return Response.json({ code: 0, data: missing && before === end - 200 * step ? [] : data });
  });
  const q = { ...query, symbol: "HBARUSDT", limit: 425 };
  await assert.rejects(fetchBitunixChartKlines(q), /Incomplete/);
  missing = false;
  const full = await fetchBitunixChartKlines(q);
  assert.ok(isCompleteCandleWindow(full, 425, 900, end / 1000));
});

test("a genuinely short listing returns every available bar and no synthetic ones", async t => {
  t.mock.method(Date, "now", () => end);
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const { data } = page(input);
    return Response.json({ code: 0, data: data.filter(row => row.time >= end - 72 * step) });
  });
  const short = await fetchBitunixChartKlines({ ...query, symbol: "NEWUSDT", limit: 401 });
  assert.ok(isCompleteCandleWindow(short, 72, 900, end / 1000));
});

test("cancelling a chart switch drops queued pages without caching a partial window", async t => {
  t.mock.method(Date, "now", () => end);
  const controller = new AbortController();
  let requests = 0;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    if (++requests === 1) controller.abort();
    return Response.json({ code: 0, data: page(input).data });
  });
  const q = { ...query, symbol: "SKYUSDT", limit: 450 };
  await assert.rejects(fetchBitunixChartKlines({ ...q, signal: controller.signal }), { name: "AbortError" });
  const complete = await fetchBitunixChartKlines(q);
  assert.equal(requests, 4);
  assert.ok(isCompleteCandleWindow(complete, 450, 900, end / 1000));
});

test("a carried open at a page seam requires the previous close and never widens the wick", async t => {
  t.mock.method(Date, "now", () => end);
  let invalid = true;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const { before, data } = page(input);
    if (before === end) {
      const prior = 100 + (end / step - 201) % 8;
      Object.assign(data[199], { open: prior + Number(invalid), low: 88, high: 92, close: 90 });
    }
    return Response.json({ code: 0, data });
  });
  const q = { ...query, symbol: "SUSDT", limit: 201 };
  await assert.rejects(fetchBitunixChartKlines(q), /Incomplete/);
  invalid = false;
  const result = await fetchBitunixChartKlines(q);
  assert.equal(result[1].open, result[0].close);
  assert.equal(result[1].high, 92);
  assert.equal(result[1].low, 88);
});

test("a 4H scrollback page ends exactly before the existing chart and leaves the recent cache alone", async t => {
  t.mock.method(Date, "now", () => end);
  t.mock.method(globalThis, "fetch", async (input: string) => Response.json({ code: 0, data: page(input).data }));
  const q = { ...query, symbol: "ASTRUSDT", timeframe: "4H" as const, limit: 301 };
  const oldest = end - 301 * step * 16;
  const history = await fetchBitunixChartKlines({ ...q, endTime: oldest - 1 });
  const current = await fetchBitunixChartKlines(q);
  assert.ok(isCompleteCandleWindow([...history, ...current], 602, 14400, end / 1000));
});
