import { createFailoverMarketData } from "@/core/application/market-data/failover";
import { pinnedMarketData } from "@/core/application/market-data/source-selection";
import type { MarketDataSource } from "@/core/application/ports/market-data-port";
import type { MarketExchange } from "@/core/domain/market/exchange";
import { binanceMarketData, fetchSpotUsdtSymbols } from "@/infrastructure/market-data/binance-client";
import { bybitMarketData, fetchBybitSpotUsdtSymbols } from "@/infrastructure/market-data/bybit-client";
import { bitunixMarketData, fetchBitunixUsdtSymbols } from "@/infrastructure/market-data/bitunix-client";
import { bitunixBrowserMarketData } from "@/infrastructure/market-data/bitunix-browser-client";
import { prepareBitunixSignals } from "@/infrastructure/market-data/bitunix-signal-preparation";

const useBitunix = (process.env.NEXT_PUBLIC_SIGNAL_EXCHANGE ?? "bitunix") === "bitunix";

/**
 * Named market sources for charts, scanners and published setup lifecycle.
 *
 * The default selection uses Bitunix for new setups. The Binance fallback
 * mode selects Binance with Bybit as fallback. Existing setups keep their
 * original adapter in both modes.
 */
export const marketDataSources: readonly MarketDataSource[] = [
  {
    exchange: "bitunix",
    marketData: typeof window === "undefined" ? bitunixMarketData : bitunixBrowserMarketData,
    pinnedOnly: !useBitunix,
  },
  { exchange: "binance", marketData: binanceMarketData, pinnedOnly: useBitunix },
  { exchange: "bybit", marketData: bybitMarketData, pinnedOnly: useBitunix },
];

export const marketData = {
  ...createFailoverMarketData([binanceMarketData, bybitMarketData]),
  sources: marketDataSources,
  prepareSignals: useBitunix ? prepareBitunixSignals : undefined,
};

export function getMarketDataSource(exchange: MarketExchange) {
  return pinnedMarketData(marketDataSources, exchange);
}

/**
 * Tradable USDT spot symbols. Falls back to Bybit's board when Binance's
 * exchange info is unavailable, so symbol search never comes back empty.
 */
export async function fetchUsdtSymbolCatalog(): Promise<string[]> {
  if (useBitunix) return fetchBitunixUsdtSymbols();
  try {
    return await fetchSpotUsdtSymbols();
  } catch (error) {
    try {
      return await fetchBybitSpotUsdtSymbols();
    } catch {
      throw error instanceof Error ? error : new Error("Symbol catalog unavailable");
    }
  }
}
