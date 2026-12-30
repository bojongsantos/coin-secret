import type { MarketDataPort } from "@/core/application/ports/market-data-port";
import type { Candle, MarketTicker } from "@/core/domain/models";
import { sleep } from "@/infrastructure/market-data/exchange-http";
import { ReadFailure, responseReadFailure } from "@/shared/lib/read-failure";

// The proxy shares one quota across candles and tickers. Chart switches
// cancel pending work, but the server's cooldown still applies to the new pair.
const MAX_WAIT_MS = 12_000;
let retryAt = 0;

async function read<T>(params: URLSearchParams, signal?: AbortSignal): Promise<T> {
  const deadline = Date.now() + MAX_WAIT_MS;
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    if (retryAt > Date.now()) {
      while (retryAt > Date.now()) {
        if (retryAt > deadline) {
          throw new ReadFailure("Too many requests. Please wait before refreshing.", true, retryAt - Date.now());
        }
        await sleep(retryAt - Date.now(), signal);
        signal?.throwIfAborted();
      }
      // Stagger callers waiting on the same window, without reserving
      // a slot for a chart that was closed during the wait.
      retryAt = Date.now() + 125;
    }
    const response = await fetch(`/api/market/bitunix?${params}`, { signal });
    if (response.ok) return response.json() as Promise<T>;
    const failure = responseReadFailure(response.status, "Bitunix market data", response.headers.get("Retry-After"));
    if (response.status !== 429) throw failure;
    retryAt = Math.max(retryAt, Date.now() + failure.retryAfterMs);
    if (attempt || retryAt > deadline) throw failure;
  }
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
