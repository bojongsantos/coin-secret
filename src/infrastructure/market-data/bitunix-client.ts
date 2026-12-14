import type { KlineQuery, MarketDataPort } from "@/core/application/ports/market-data-port";
import type { Candle, MarketTicker, Timeframe } from "@/core/domain/models";
import { exchangeNumber, requestExchangeJson } from "@/infrastructure/market-data/exchange-http";

const baseUrl = "https://fapi.bitunix.com";
const label = "Bitunix";
const pageSize = 200;
const intervals: Record<Timeframe, string> = { "15m": "15m", "1H": "1h", "4H": "4h", "1D": "1d" };
type Fields = Record<string, unknown>;

// Space requests from concurrent workers below the documented 10 requests/s/IP.
let nextRequestAt = 0;

async function request(path: string, signal?: AbortSignal): Promise<Fields[]> {
  signal?.throwIfAborted();
  const now = Date.now();
  const wait = Math.max(0, nextRequestAt - now);
  nextRequestAt = now + wait + 125;
  if (wait) {
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        reject(signal?.reason);
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", abort);
        resolve();
      }, wait);
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
  const result = await requestExchangeJson<{ code: number; data: Fields[] }>(
    baseUrl, `/api/v1/futures/market/${path}`, label, signal,
  );
  if (result.code !== 0 || !Array.isArray(result.data)) throw new Error(`Bitunix market error ${result.code}`);
  return result.data;
}

function number(row: Fields, key: string) {
  return exchangeNumber(row[key], key, label);
}

function toTicker(row: Fields): MarketTicker {
  const previous = number(row, "open");
  const lastPrice = exchangeNumber(row.lastPrice ?? row.last, "lastPrice", label);
  if (previous <= 0 || lastPrice <= 0) throw new Error("Invalid Bitunix ticker prices");
  return {
    symbol: String(row.symbol),
    lastPrice,
    priceChange: lastPrice - previous,
    priceChangePercent: (lastPrice / previous - 1) * 100,
    highPrice: number(row, "high"),
    lowPrice: number(row, "low"),
    quoteVolume: number(row, "quoteVol"),
    volume: number(row, "baseVol"),
  };
}

export async function fetchBitunixKlines(query: KlineQuery): Promise<Candle[]> {
  const limit = Math.max(1, Math.min(1_000, Math.floor(query.limit ?? pageSize)));
  const candles = new Map<number, Candle>();
  let endTime = query.endTime === undefined ? undefined : Math.floor(query.endTime) + 1;
  while (candles.size < limit) {
    const params = new URLSearchParams({
      symbol: query.symbol,
      interval: intervals[query.timeframe],
      limit: String(Math.min(pageSize, limit - candles.size)),
      type: "LAST_PRICE",
    });
    if (endTime !== undefined) params.set("endTime", String(endTime));
    const rows = await request(`kline?${params}`, query.signal);
    if (rows.length === 0) break;
    let earliest = Infinity;
    for (const row of rows) {
      const timestamp = number(row, "time");
      if (endTime !== undefined && timestamp >= endTime) continue;
      earliest = Math.min(earliest, timestamp);
      if (query.startTime !== undefined && timestamp < query.startTime) continue;
      const time = Math.floor(timestamp / 1_000);
      candles.set(time, {
        time,
        open: number(row, "open"),
        high: number(row, "high"),
        low: number(row, "low"),
        close: number(row, "close"),
        volume: number(row, "baseVol"),
      });
    }
    if (!Number.isFinite(earliest) || (query.startTime !== undefined && earliest <= query.startTime)) break;
    endTime = earliest;
  }
  return [...candles.values()].sort((a, b) => a.time - b.time).slice(-limit);
}

export async function fetchBitunixUsdtSymbols(signal?: AbortSignal): Promise<string[]> {
  const rows = await request("trading_pairs", signal);
  return rows.flatMap((row) =>
    row.quote === "USDT" && row.symbolStatus === "OPEN" &&
    typeof row.symbol === "string" && /^[A-Z0-9]{1,16}USDT$/.test(row.symbol)
      ? [row.symbol] : [],
  );
}

export const bitunixMarketData: MarketDataPort = {
  fetchKlines: fetchBitunixKlines,
  async fetchTicker24h(symbol, signal) {
    const rows = await request(`tickers?symbols=${encodeURIComponent(symbol)}`, signal);
    const row = rows.find((item) => item.symbol === symbol);
    if (!row) throw new Error(`No Bitunix ticker for ${symbol}`);
    return toTicker(row);
  },
  async fetchTickers24h(symbols, signal) {
    if (symbols.length === 0) return [];
    const wanted = new Set(symbols);
    const rows = await request("tickers", signal);
    return rows.flatMap((row) => {
      if (!wanted.has(String(row.symbol))) return [];
      try {
        return [toTicker(row)];
      } catch {
        return [];
      }
    });
  },
};
