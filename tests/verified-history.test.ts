import assert from "node:assert/strict";
import test from "node:test";
import { fetchPublishedCandles } from "@/core/application/market-data/source-selection";
import { verifiedHistory } from "@/core/application/market-data/verified-history";
import type { MarketDataPort } from "@/core/application/ports/market-data-port";
import { traceSetupLifecycle } from "@/core/domain/analysis/setup-lifecycle";
import { publishedScanLimit, readPublishedSetup } from "@/core/domain/analysis/supply-demand";
import { bitunixMarketData } from "@/infrastructure/market-data/bitunix-client";

const plan = {
  symbol: "BTCUSDT", timeframe: "15m", publishedAt: 1861.001,
  direction: "long", entry: 100, stopLoss: 90, target1: 110, target2: 120,
} as const;
const bar = (time: number, low = 102, high = 106) => ({ time, low, high, open: 104, close: 104, volume: 1 });
const history = [bar(0), bar(900), bar(1800, 99)];
const minutes = Array.from({ length: 15 }, (_, i) => bar(1800 + i * 60, i === 3 ? 99 : 102));
const tail = [bar(2700), bar(2760, 102, 111)];
const feed = (fetchMinutes?: MarketDataPort["fetchMinutes"]) => ({ ...bitunixMarketData, fetchMinutes });

test("verified replay requests decision windows and only closed minutes in the live tail", async t => {
  t.mock.method(Date, "now", () => 2820_345);
  const signal = new AbortController().signal;
  const calls: number[][] = [];
  const source = feed(async (symbol, start, end, abort) => {
    assert.equal(symbol, plan.symbol);
    assert.equal(abort, signal);
    calls.push([start, end]);
    return start === 1800 ? minutes : tail;
  });
  const before = structuredClone(history);
  const tape = await verifiedHistory(source, history, plan, signal);
  assert.deepEqual(calls, [[1800, 2700], [2700, 2820]]);
  assert.deepEqual(history, before);
  const life = traceSetupLifecycle(tape, plan, 0, 104, plan.publishedAt);
  assert.equal(life.status, "Target 1 reached");
  assert.equal(tape[life.filledIndex!].time, 1980);
  assert.equal(tape[life.target1Index!].time, 2760);
});

test("missing or out-of-order minutes defer decisions, including a delayed coarse history", async t => {
  let now = 2820;
  t.mock.method(Date, "now", () => now * 1000);
  for (const inconsistent of [[], [tail[0]], [...tail].reverse(), [...tail, bar(2820)]]) {
    const source = feed(async (_, start) => start === 1800 ? minutes : inconsistent);
    assert.deepEqual(await verifiedHistory(source, history, plan), []);
  }
  assert.deepEqual(await verifiedHistory(feed(async () => []), history, plan), []);
  const unexpected = feed(async () => assert.fail("no reads outside the verified interval"));
  for (now of [2640, 3600]) assert.deepEqual(await verifiedHistory(unexpected, history, plan), []);
  assert.equal(await verifiedHistory(unexpected, history, { ...plan, publishedAt: undefined }), history);
  assert.equal(await verifiedHistory(feed(), history, plan), history);
});

test("a preexisting publication replays older entry minutes on its pinned feed beyond 1000 bars", async t => {
  const end = Date.UTC(2026, 11, 14, 12) / 1000;
  t.mock.method(Date, "now", () => end * 1000);
  const base = end - 1030 * 900;
  const open = base + 10 * 900;
  const published = {
    ...plan, exchange: "bitunix" as const, zoneBaseTime: base, publishedAt: open + 61.02,
    zoneTop: 100, zoneBottom: 95, confidence: 80, status: "Running",
  };
  const coarse = Array.from({ length: 1030 }, (_, i) => bar(base + i * 900));
  coarse[10] = bar(open, 89, 124);
  coarse[1029] = bar(end - 900, 103, 111);
  const calls: number[] = [];
  const source: MarketDataPort = {
    ...feed(async (symbol, start, until) => {
      assert.equal(symbol, published.symbol);
      assert.deepEqual([start, until], [open, open + 900]);
      const series = Array.from({ length: 15 }, (_, i) => bar(open + i * 60));
      series[0] = bar(open, 89, 124);
      series[3] = bar(open + 180, 99);
      return series;
    }),
    async fetchKlines({ limit = 0, endTime = end * 1000 - 1 }) {
      calls.push(limit);
      return coarse.filter(c => c.time * 1000 <= endTime).slice(-limit);
    },
  };
  const history = await fetchPublishedCandles([{ exchange: "bitunix", marketData: source }], published.exchange,
    { symbol: published.symbol, timeframe: published.timeframe, limit: publishedScanLimit(base, "15m") }, base);
  assert.deepEqual(calls, [1000, 30]);
  const tape = await verifiedHistory(source, history, published);
  const result = readPublishedSetup(tape, published, 104);
  assert.equal(result.status, "Target 1 reached");
  assert.equal(result.setup?.entry, published.entry);
  assert.equal(result.setup?.target2, published.target2);
  assert.equal(result.setup?.stopLoss, published.stopLoss);
  const life = traceSetupLifecycle(tape, published, 0, 104, published.publishedAt);
  assert.equal(tape[life.filledIndex!].time, open + 180);
  assert.equal(tape[life.target1Index!].time, end - 900);
  assert.equal(history.length, 1030);
});
