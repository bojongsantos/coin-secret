import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import type { KlineQuery, MarketDataPort, MarketDataSource } from "@/core/application/ports/market-data-port";
import type { MarketExchange } from "@/core/domain/market/exchange";
import { isMarketExchange } from "@/core/domain/market/exchange";
import type { Candle, MarketTicker } from "@/core/domain/models";

export type { MarketDataSource } from "@/core/application/ports/market-data-port";

export function sourcesForMarketData(marketData: MarketDataPort): readonly MarketDataSource[] {
  return marketData.sources ?? [{ exchange: null, marketData }];
}

export function sourcesForNewSetups(sources: readonly MarketDataSource[]): readonly MarketDataSource[] {
  return sources.filter((source) => !source.pinnedOnly);
}

export function pinnedMarketData(sources: readonly MarketDataSource[], exchange: MarketExchange): MarketDataPort {
  const source = sources.find((candidate) => candidate.exchange === exchange);
  if (!source) throw new Error(`${exchange} market data unavailable`);
  return source.marketData;
}

export interface MarketSnapshot extends MarketDataSource {
  ticker: MarketTicker;
  candles: Candle[];
}

type TickerBatch = ReadonlyMap<string, MarketTicker> | (() => Promise<ReadonlyMap<string, MarketTicker>>);

/** Each venue's batch starts only when selected and is shared across symbols. */
export function createTickerBatches(
  sources: readonly MarketDataSource[],
  symbols: string[],
  signal?: AbortSignal,
): ReadonlyMap<MarketDataPort, () => Promise<ReadonlyMap<string, MarketTicker>>> {
  return new Map(sources.map((source) => {
    let pending: Promise<ReadonlyMap<string, MarketTicker>> | undefined;
    return [source.marketData, () => {
      pending ??= Promise.resolve()
        .then(() => source.marketData.fetchTickers24h(symbols, signal))
        .then((tickers) => new Map(tickers.map((ticker) => [ticker.symbol, ticker])));
      return pending;
    }];
  }));
}

/** Page back on the same feed. Never infer a fill from a partial window. */
export async function extendPublishedHistory(
  source: MarketDataPort, query: KlineQuery, recent: Candle[], base: number,
): Promise<Candle[]> {
  if (!recent.length || base <= 0 || recent[0].time <= base || query.limit !== 1000) return recent;
  const step = TIMEFRAME_SECONDS[query.timeframe];
  let history = recent;
  // Bound upstream work per sweep. An incomplete replay keeps the publication locked.
  for (let page = 0; page < 7 && history[0].time > base; page++) {
    query.signal?.throwIfAborted();
    const end = history[0].time;
    const limit = Math.min(1000, Math.ceil((end - base) / step));
    const older = await source.fetchKlines({ ...query, limit, endTime: end * 1000 - 1 });
    if (!older.length || older.at(-1)!.time !== end - step) return [];
    history = older.concat(history);
  }
  if (history[0].time > base || history.some((bar, i) => i > 0 && bar.time - history[i - 1].time !== step)) return [];
  return history;
}

/** Unknown provenance cannot establish a new lifecycle or result proof. */
export async function fetchPublishedCandles(
  sources: readonly MarketDataSource[],
  exchange: unknown,
  query: KlineQuery,
  base?: number,
): Promise<Candle[]> {
  if (!isMarketExchange(exchange)) throw new Error("Published setup exchange is unknown");
  const source = pinnedMarketData(sources, exchange);
  const recent = await source.fetchKlines(query);
  return base ? extendPublishedHistory(source, query, recent, base) : recent;
}

/** Wait for both reads before moving to another venue or starting another poll. */
export async function readMarketWindow(market: MarketDataPort, query: KlineQuery, batchedTicker?: MarketTicker) {
  if (!batchedTicker && market.fetchChartSnapshot) return market.fetchChartSnapshot(query);
  const [candles, ticker] = await Promise.allSettled([
    market.fetchKlines(query),
    batchedTicker ? Promise.resolve(batchedTicker) : market.fetchTicker24h(query.symbol, query.signal),
  ]);
  if (candles.status === "rejected") throw candles.reason;
  if (ticker.status === "rejected") throw ticker.reason;
  return { candles: candles.value, ticker: ticker.value };
}

/** A failed half is discarded; the next exchange supplies both halves again. */
export async function loadMarketSnapshot(
  sources: readonly MarketDataSource[],
  query: KlineQuery,
  pinnedExchange?: MarketExchange,
  tickersBySource?: ReadonlyMap<MarketDataPort, TickerBatch>,
): Promise<MarketSnapshot> {
  const candidates = pinnedExchange
    ? sources.filter((source) => source.exchange === pinnedExchange)
    : sourcesForNewSetups(sources);
  for (const source of candidates) {
    query.signal?.throwIfAborted();
    let batch: ReadonlyMap<string, MarketTicker> | undefined;
    try {
      const stored = tickersBySource?.get(source.marketData);
      batch = typeof stored === "function" ? await stored() : stored;
    } catch {
      // A shared rejected batch benches this venue for the whole scan, rather
      // than causing a fresh failing ticker/candle pair for every symbol.
      query.signal?.throwIfAborted();
      // Unnamed single-provider ports retain their individual-ticker fallback.
      // Production named sources are benched for the remainder of this scan.
      if (source.exchange !== null) continue;
    }
    query.signal?.throwIfAborted();
    try {
      const { candles, ticker } = await readMarketWindow(source.marketData, query, batch?.get(query.symbol));
      query.signal?.throwIfAborted();
      if (candles.length > 0) return { ...source, candles, ticker };
    } catch {
      query.signal?.throwIfAborted();
    }
  }
  throw new Error(pinnedExchange ? `${pinnedExchange} market data unavailable` : "Chart market data unavailable");
}
