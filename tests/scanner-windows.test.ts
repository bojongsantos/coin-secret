import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ZONE_SCAN_WINDOW } from "@/core/domain/analysis/supply-demand";
import { TIMEFRAMES, TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import { closedBitunixWindow, fetchBitunixKlines, seedBitunixWindow } from "@/infrastructure/market-data/bitunix-client";
import { createScannerWindows } from "@/infrastructure/monitoring/scanner-windows";

const end = Date.UTC(2026, 11, 30, 12) / 1000;
const symbol = "BTCUSDT";
const tape = (step: number, until = end) => Array.from({ length: ZONE_SCAN_WINDOW }, (_, i) => ({
  time: until - (ZONE_SCAN_WINDOW - i) * step, open: 100, low: 96, high: 101, close: 99, volume: 5,
}));
const reset = () => (globalThis as typeof globalThis & {
  coinSecretBitunix: { recentWindows: Map<string, unknown> };
}).coinSecretBitunix.recentWindows.clear();

test("a cold process recovers closed scanner windows and only requests bars since the checkpoint", async t => {
  const dir = await mkdtemp(join(tmpdir(), "cs-windows-"));
  t.after(async () => { reset(); await rm(dir, { recursive: true }); });
  let now = end;
  t.mock.method(Date, "now", () => now * 1000);
  const cache = () => createScannerWindows(dir, [symbol]);
  for (const tf of TIMEFRAMES) assert.ok(seedBitunixWindow(symbol, tf, end, tape(TIMEFRAME_SECONDS[tf])));
  await cache().save();
  assert.equal((await readdir(dir)).length, 3);
  reset();
  now += 900;
  await cache().restore();
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(new URL(url).searchParams.get("limit")!);
    const data = tape(900, now).slice(-2).reverse().map(bar => ({ ...bar, time: bar.time * 1000, baseVol: bar.volume }));
    return Response.json({ code: 0, data });
  });
  for (const timeframe of TIMEFRAMES) {
    const bars = await fetchBitunixKlines({ symbol, timeframe, limit: ZONE_SCAN_WINDOW });
    assert.deepEqual(bars, tape(TIMEFRAME_SECONDS[timeframe], timeframe === "15m" ? now : end));
  }
  assert.deepEqual(requests, ["2"]);
  assert.equal(seedBitunixWindow(symbol, "15m", end, tape(900)), false);
});

test("old, broken, future, mismatched or discontinuous checkpoints never supply signals", async t => {
  const dir = await mkdtemp(join(tmpdir(), "cs-windows-"));
  t.after(async () => { reset(); await rm(dir, { recursive: true }); });
  let now = end;
  t.mock.method(Date, "now", () => now * 1000);
  const cache = createScannerWindows(dir, [symbol]);
  const read = () => closedBitunixWindow(symbol, "15m", ZONE_SCAN_WINDOW, end);
  assert.equal(seedBitunixWindow(symbol, "15m", end, tape(900).slice(0, -1)), false);
  assert.ok(seedBitunixWindow(symbol, "15m", end, tape(900)));
  await cache.save();
  reset();
  await createScannerWindows(dir, ["DOGEUSDT"]).restore();
  assert.equal(closedBitunixWindow("DOGEUSDT", "15m", ZONE_SCAN_WINDOW, end), undefined);
  for (const offset of [-900, 7200]) {
    now = end + offset;
    await cache.restore();
    assert.equal(read(), undefined);
  }
  now = end;
  await writeFile(join(dir, (await readdir(dir))[0]), "broken");
  await cache.restore();
  assert.equal(read(), undefined);
});
