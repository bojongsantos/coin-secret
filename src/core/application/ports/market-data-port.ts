import type { Candle, MarketTicker, Timeframe } from "@/core/domain/models";
import type { MarketExchange } from "@/core/domain/market/exchange";

export interface KlineQuery {
  symbol: string;
  timeframe: Timeframe;
  /** Maximum candles to return. Providers cap this at their own page size. */
  limit?: number;
  signal?: AbortSignal;
  /** Upper bound of the window, in milliseconds. Used to page backwards. */
  endTime?: number;
  /** Lower bound of the window, in milliseconds. Used to page forwards. */
  startTime?: number;
}

export interface MarketDataPort {
  /** Closed 1m bars. Epoch seconds, start inclusive, end exclusive. */
  fetchMinutes?(symbol: string, start: number, end: number, signal?: AbortSignal): Promise<Candle[]>;
  unavailableWindow?(symbol: string, timeframe: Timeframe): boolean;
  /** Tradable price precision in canonical per-token units. */
  orderPriceDecimals?(symbol: string): number | undefined;
  readonly supportsFourHourScan?: boolean;
  prepareSignals?(symbols: string[]): Promise<ReadonlySet<string>>;
  /** Named alternatives, used to choose one complete snapshot rather than mix requests. */
  sources?: readonly MarketDataSource[];
  /** Read the chart window and its ticker in one round trip when supported. */
  fetchChartSnapshot?(query: KlineQuery): Promise<{ candles: Candle[]; ticker: MarketTicker }>;
  fetchKlines(query: KlineQuery): Promise<Candle[]>;
  fetchTicker24h(symbol: string, signal?: AbortSignal): Promise<MarketTicker>;
  fetchTickers24h(symbols: string[], signal?: AbortSignal): Promise<MarketTicker[]>;
}

export interface MarketDataSource {
  exchange: MarketExchange | null;
  marketData: MarketDataPort;
  pinnedOnly?: boolean;
}
