import { DEFAULT_WATCHLIST } from "@/config/default-watchlist";
import { detectSupplyDemand, ZONE_SCAN_WINDOW } from "@/core/domain/analysis/supply-demand";
import { coinIconSources } from "@/core/domain/market/coin-icon";
import { bitunixMarketData, fetchBitunixUsdtSymbols } from "@/infrastructure/market-data/bitunix-client";
import { prepareBitunixSignals } from "@/infrastructure/market-data/bitunix-signal-preparation";
import { mapConcurrent } from "@/shared/lib/async";

async function main() {
  const started = performance.now();
  let coldScanError: string | undefined;
  try {
    await prepareBitunixSignals(DEFAULT_WATCHLIST);
  } catch (error) {
    coldScanError = error instanceof Error ? error.message : "Cold scan preparation failed";
  }
  const coldScanMs = Math.round(performance.now() - started);
  const signal = AbortSignal.timeout(5 * 60_000);
  const catalog = new Set(await fetchBitunixUsdtSymbols(signal));
  if (catalog.size === 0) throw new Error("Bitunix returned no open USDT futures pairs");
  const covered = DEFAULT_WATCHLIST.filter((symbol) => catalog.has(symbol));
  const tickers = new Set((await bitunixMarketData.fetchTickers24h(covered, signal)).map(({ symbol }) => symbol));
  const rows = await mapConcurrent(covered, async (symbol) => {
    const timeframes = await Promise.all((["15m", "1H"] as const).map(async (timeframe) => {
      try {
        const candles = await bitunixMarketData.fetchKlines({ symbol, timeframe, limit: ZONE_SCAN_WINDOW, signal });
        if (candles.length < ZONE_SCAN_WINDOW) return { timeframe, candles: candles.length, status: "insufficient_history" };
        const setup = detectSupplyDemand(candles).setup;
        return { timeframe, candles: candles.length, status: setup ? "setup_detected" : "no_setup" };
      } catch {
        return { timeframe, status: "data_unavailable" };
      }
    }));
    return { symbol, hasTicker: tickers.has(symbol), logoCandidates: coinIconSources(symbol.replace(/USDT$/, "")), timeframes };
  }, 4);
  const missing = DEFAULT_WATCHLIST.filter((symbol) => !catalog.has(symbol));
  // These are candidates for manual contract/unit verification, never aliases
  // applied by the scanner on the basis of a similar symbol alone.
  const possibleAliases = Object.fromEntries(missing.map((symbol) => [
    symbol, [...catalog].filter((candidate) => /^(?:1K|1000|10000|1000000|1M)$/.test(candidate.slice(0, -symbol.length)) && candidate.endsWith(symbol)),
  ]));
  console.log(JSON.stringify({ coldScanMs, coldScanError, durationMs: Math.round(performance.now() - started), requested: DEFAULT_WATCHLIST.length, covered: covered.length, missing, possibleAliases, rows }, null, 2));
  const knownUnavailable = new Set(["UUSDT", "PUMPUSDT", "NEXOUSDT", "GNOUSDT", "DCRUSDT", "XECUSDT", "SPCXBUSDT", "MUBUSDT", "DGBUSDT", "SNDKBUSDT", "CRCLBUSDT", "TFUELUSDT", "XNOUSDT", "REQUSDT"]);
  if (coldScanError || missing.some((symbol) => !knownUnavailable.has(symbol)) ||
    rows.some((row) => !row.hasTicker || row.timeframes.some(({ status }) => status === "data_unavailable" || status === "insufficient_history"))) {
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Bitunix check failed");
  process.exitCode = 1;
});
