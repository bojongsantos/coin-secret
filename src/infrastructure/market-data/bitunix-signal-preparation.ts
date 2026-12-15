import { ZONE_SCAN_WINDOW } from "@/core/domain/analysis/supply-demand";
import { bitunixMarketData, fetchBitunixUsdtSymbols } from "@/infrastructure/market-data/bitunix-client";
import { mapConcurrent } from "@/shared/lib/async";

let pending: Promise<ReadonlySet<string>> | undefined;
let pendingKey: string | undefined;

/** Warm Bitunix history before taking the database transaction lock. */
export async function prepareBitunixSignals(symbols: string[]): Promise<ReadonlySet<string>> {
  const key = JSON.stringify(symbols);
  if (pending && pendingKey === key) return pending;
  const work = async () => {
    const signal = AbortSignal.timeout(105_000);
    const catalog = new Set(await fetchBitunixUsdtSymbols(signal));
    if (!catalog.has("BTCUSDT") || !catalog.has("ETHUSDT")) throw new Error("Bitunix catalog is incomplete");
    const unsupported = new Set(symbols.filter((symbol) => !catalog.has(symbol)));
    const windows = symbols.filter((symbol) => !unsupported.has(symbol))
      .flatMap((symbol) => (["15m", "1H"] as const).map((timeframe) => ({ symbol, timeframe })));
    const ready = await mapConcurrent(windows, async ({ symbol, timeframe }) => {
      if (signal.aborted) return false;
      try {
        const candles = await bitunixMarketData.fetchKlines({ symbol, timeframe, limit: ZONE_SCAN_WINDOW, signal });
        return candles.length === ZONE_SCAN_WINDOW;
      } catch {
        return false;
      }
    }, 12);
    if (!ready.every(Boolean)) throw new Error("Bitunix signal history is still warming");
    return unsupported;
  };
  const job = work();
  pending = job;
  pendingKey = key;
  try {
    return await job;
  } finally {
    if (pending === job) {
      pending = undefined;
      pendingKey = undefined;
    }
  }
}
