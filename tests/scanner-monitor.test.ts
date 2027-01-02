import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { createQuoteMonitor } from "@/infrastructure/market-data/bitunix-monitor";
import { needsQuoteVerification } from "@/core/domain/analysis/signal-filters";
import type { SdScanHit, SdScanResult } from "@/core/application/scanner/supply-demand-scan-service";

const now = Date.UTC(2026, 11, 29, 0, 0, 10);
const hit: SdScanHit = {
  symbol: "BTCUSDT", base: "BTC", timeframe: "15m", direction: "long", exchange: "bitunix", status: "Limit Order",
  zoneType: "demand", zoneBaseTime: now / 1000 - 900, zoneTop: 100, zoneBottom: 95, strength: "tested",
  publishedAt: now / 1000 - 5, entry: 100, stopLoss: 90, target1: 110, target2: 120, lastPrice: 103,
  confidence: 70, zones: 1, change24h: 0, volume24h: 42,
};
function scan(plan = hit, at = now): SdScanResult {
  return { demand: [plan], supply: [], demandTotal: 1, supplyTotal: 0, market: [], errors: [], scannedAt: new Date(at).toISOString() };
}
const trade = (price: number, at = now, symbol = hit.symbol) => ({ ch: "trade", symbol, data: [{ t: new Date(at).toISOString(), p: String(price) }] });

test("crossing and returning holds a limit out of promotion without changing history or inferring a fill", () => {
  const monitor = createQuoteMonitor();
  const original = scan();
  monitor.remember(original);
  for (const invalid of [trade(99, now - 16_000), trade(99, now - 6_000), trade(99, now + 3_000), trade(NaN), trade(99, now, "ETHUSDT")]) {
    monitor.observe(invalid, now);
    assert.equal(monitor.pending(hit, now), false);
  }
  monitor.observe(trade(100), now);
  monitor.observe(trade(104, now + 1_000), now + 1_000);
  const view = monitor.overlay(original, now + 1_000).demand[0];
  assert.equal(view.verificationPending, true);
  assert.equal(view.lastPrice, 104);
  assert.equal(view.status, "Limit Order");
  assert.equal(hit.lastPrice, 103);
  assert.equal(hit.verificationPending, undefined);
  assert.equal(monitor.pending({ ...hit, timeframe: "4H" }, now + 1_000), false);
  assert.equal(monitor.pending({ ...hit, exchange: "binance" }, now + 1_000), false);
  const running = { ...hit, status: "Running" };
  monitor.remember(scan(running, now + 60_000));
  monitor.remember(original);
  assert.equal(monitor.pending(running, now + 60_000), false);
  monitor.remember(scan({ ...running, verificationPending: true }, now + 120_000));
  assert.ok(monitor.pending(running, now + 121_000));
  assert.equal(monitor.pending({ ...running, status: "Target 2 reached" }, now + 121_000), false);
});

test("scaled contracts, short targets and stops use the plan feed and direction", () => {
  const monitor = createQuoteMonitor();
  const scaled = { ...hit, symbol: "PEPEUSDT" };
  monitor.remember(scan(scaled));
  monitor.observe(trade(102_000, now, "1000PEPEUSDT"), now);
  assert.equal(monitor.overlay(scan(scaled), now).demand[0].lastPrice, 102);
  assert.equal(monitor.overlay(scan(scaled), now + 18_000).demand[0].lastPrice, 103);
  for (const direction of ["short", "long"] as const) {
    const plan = { ...hit, direction, ...(direction === "short" ? { target1: 90, target2: 80, stopLoss: 110 } : {}) };
    for (const price of [plan.entry, plan.target1]) assert.ok(needsQuoteVerification(plan, price));
    assert.equal(needsQuoteVerification(plan, (plan.entry + plan.target1) / 2), false);
    for (const status of ["Filled", "Running", "Target 1 reached"]) {
      assert.ok(needsQuoteVerification({ ...plan, status }, plan.stopLoss));
      assert.ok(needsQuoteVerification({ ...plan, status }, plan.target2));
      assert.equal(needsQuoteVerification({ ...plan, status }, plan.target1), status !== "Target 1 reached");
    }
  }
});

test("server scanner is singleton, realigns after slow failures and pauses for a migration", async () => {
  const timers: Array<{ work: () => Promise<void>; delay: number }> = [];
  let clock = now;
  let calls = 0;
  let feeds = 0;
  const env: Record<string, string> = {};
  const exports: { startScanner?: () => void } = {};
  const dependencies = {
    DEFAULT_WATCHLIST: ["BTCUSDT"], watchBitunixTrades: () => { feeds++; }, quoteMonitor: { remember: () => {} },
    refreshPublishedBoard: async () => {
      assert.equal(timers.length, 0);
      if (++calls === 1) { clock += 91_000; throw new Error("clock fixture"); }
      return { result: scan() };
    },
  };
  runInNewContext(ts.transpileModule(readFileSync("src/infrastructure/monitoring/scanner-clock.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports, process: { env }, Date: { now: () => clock }, console: { info() {}, warn() {} },
    require: () => dependencies,
    setTimeout(work: () => Promise<void>, delay: number) {
      timers.push({ work, delay });
      return { unref() {} };
    },
  });
  exports.startScanner!();
  exports.startScanner!();
  assert.equal(feeds, 1);
  assert.equal(timers.length, 1);
  await timers.shift()!.work();
  assert.equal(timers[0].delay, 15_000);
  await timers.shift()!.work();
  assert.equal((clock + timers[0].delay) % 60_000, 5_000);
  env.COINSECRET_MIGRATION_PAUSED = "1";
  await timers.shift()!.work();
  assert.equal(calls, 2);
  assert.equal(timers.length, 1);
});
