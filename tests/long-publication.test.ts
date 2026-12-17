import assert from "node:assert/strict";
import test from "node:test";
import { extendPublishedHistory } from "@/core/application/market-data/source-selection";
import { readPublishedSetup } from "@/core/domain/analysis/supply-demand";
import type { MarketDataPort } from "@/core/application/ports/market-data-port";

const base = 1796426100;
const bars = Array.from({ length: 1200 }, (_, i) => ({
  time: base + 900 * i, open: 6.7, close: 6.6, low: 6.12, high: i === 180 ? 7.45 : 6.9, volume: 1,
}));
const plan = { direction: "short" as const, zoneBaseTime: base, publishedAt: base + 2713,
  entry: 7.0675, target1: 6.04692, target2: 5.02634, stopLoss: 8.08808, zoneTop: 8, zoneBottom: 7.0675, confidence: 70, status: "Running" };
const query = { symbol: "GMXUSDT", timeframe: "15m" as const, limit: 1000 };
const recent = bars.slice(-1000);

test("paged replay retains GMX and still detects exits after the entry rolls off screen", async () => {
  const source = { fetchKlines: async ({ limit, endTime }) => {
    assert.equal(limit, 200);
    assert.equal(endTime, recent[0].time * 1000 - 1);
    return bars.slice(0, 200);
  } } as MarketDataPort;
  const full = await extendPublishedHistory(source, query, recent, base);
  assert.equal(readPublishedSetup(full, plan, 6.6).status, "Running");
  assert.equal(readPublishedSetup(recent, plan, 6.6).status, null);
  assert.equal(readPublishedSetup(recent, plan, 6.6, { includeTerminal: true }).setup?.entry, plan.entry);
  assert.equal(readPublishedSetup([...full, { ...bars[0], time: base + 1200 * 900, low: 5 }], plan, 5).status, "Target 2 reached");
});

test("a gap between history pages never proves a fill", async () => {
  const source = { fetchKlines: async () => bars.slice(0, 199) } as unknown as MarketDataPort;
  assert.deepEqual(await extendPublishedHistory(source, query, recent, base), []);
});
