/** Exchange feed whose prices define a chart or published setup. */
export const MARKET_EXCHANGES = ["binance", "bybit", "bitunix"] as const;
export type MarketExchange = (typeof MARKET_EXCHANGES)[number];

export function isMarketExchange(value: unknown): value is MarketExchange {
  return MARKET_EXCHANGES.some((exchange) => exchange === value);
}
