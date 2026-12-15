import type { MarketDataPort } from "@/core/application/ports/market-data-port";
import type { Candle, MarketTicker } from "@/core/domain/models";

async function read<T>(params: URLSearchParams, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/market/bitunix?${params}`, { signal });
  if (!response.ok) throw new Error("Bitunix market data unavailable");
  return response.json() as Promise<T>;
}

function ticker(symbol: string, signal?: AbortSignal) {
  return read<MarketTicker>(new URLSearchParams({ symbol }), signal);
}

export const bitunixBrowserMarketData: MarketDataPort = {
  fetchKlines({ symbol, timeframe, limit, startTime, endTime, signal }) {
    const params = new URLSearchParams({ symbol, timeframe });
    if (limit !== undefined) params.set("limit", String(limit));
    if (startTime !== undefined) params.set("startTime", String(startTime));
    if (endTime !== undefined) params.set("endTime", String(endTime));
    return read<Candle[]>(params, signal);
  },
  fetchTicker24h: ticker,
  fetchTickers24h(symbols, signal) {
    return Promise.all(symbols.map((symbol) => ticker(symbol, signal)));
  },
};
