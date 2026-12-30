import { ZONE_SCAN_WINDOW } from "@/core/domain/analysis/supply-demand";
import { isCompleteCandleWindow } from "@/core/domain/market/candles";
import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import type { Timeframe } from "@/core/domain/models";
import { bitunixMarketData, fetchBitunixUsdtSymbols, recordWindowRead, setFourHourReady } from "@/infrastructure/market-data/bitunix-client";
import { mapConcurrent } from "@/shared/lib/async";

const shared = globalThis as typeof globalThis & { coinSecretWarmup?: Map<string, Promise<ReadonlySet<string>>> };
const pending = shared.coinSecretWarmup ??= new Map<string, Promise<ReadonlySet<string>>>();

/** Warm closed windows outside the transaction. A failed pair is isolated,
 * never silently rerouted to another exchange or passed to the detector. */
export async function prepareBitunixSignals(symbols: string[]): Promise<ReadonlySet<string>> {
  const key = JSON.stringify(symbols);
  const current = pending.get(key);
  if (current) return current;
  const job = warm(symbols);
  pending.set(key, job);
  try { return await job; } finally { pending.delete(key); }
}

async function warm(symbols: string[]) {
  const started = performance.now();
  const signal = AbortSignal.timeout(102_000);
  const catalog = new Set(await fetchBitunixUsdtSymbols(signal));
  if (!catalog.has("BTCUSDT") || !catalog.has("ETHUSDT")) throw new Error("Bitunix catalog is incomplete");
  const unsupported = new Set(symbols.filter((symbol) => !catalog.has(symbol)));
  const supported = symbols.filter((symbol) => !unsupported.has(symbol));
  if (!supported.length) return unsupported;
  type Window = { symbol: string; timeframe: Timeframe };
  const load = async ({ symbol, timeframe }: Window) => {
    const step = TIMEFRAME_SECONDS[timeframe];
    if (signal.aborted) return false;
    try {
      const candles = await bitunixMarketData.fetchKlines({ symbol, timeframe, limit: ZONE_SCAN_WINDOW, signal });
      const end = Math.floor(Date.now() / (step * 1000)) * step;
      return isCompleteCandleWindow(candles, ZONE_SCAN_WINDOW, step, end);
    } catch { return false; }
  };
  async function batch(windows: Window[]) {
    const ready = await mapConcurrent(windows, load, 12);
    const failed = windows.filter((_, i) => !ready[i]);
    // Retrying a venue-wide failure in one burst would starve healthy reads.
    if (failed.length && failed.length <= Math.ceil(windows.length / 10) && !signal.aborted) {
      await mapConcurrent(failed, async (item) => { ready[windows.indexOf(item)] = await load(item); }, 4);
    }
    windows.forEach(({ symbol, timeframe }, i) => recordWindowRead(symbol, timeframe, ready[i]));
    const missing = windows.filter((_, i) => !ready[i]);
    if (missing.length) console.warn("[signals.windows]", { count: missing.length, sample: missing.slice(0, 20) });
    return missing.length;
  }
  const primary = supported.flatMap((symbol) => (["15m", "1H"] as const).map((timeframe) => ({ symbol, timeframe })));
  if (await batch(primary) > Math.ceil(primary.length / 10)) throw new Error("Bitunix primary history incomplete");
  // Cold 15m/1H can consume ~90s. Stage 4H on the next warm pass
  // instead of trying 1,080 pages during the first hosting request.
  if (bitunixMarketData.supportsFourHourScan || performance.now() - started < 45_000) {
    const missing = await batch(supported.map((symbol) => ({ symbol, timeframe: "4H" })));
    if (missing <= Math.floor(supported.length / 10)) setFourHourReady();
  }
  return unsupported;
}
