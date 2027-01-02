import type { KlineQuery, MarketDataPort } from "@/core/application/ports/market-data-port";
import { isCompleteCandleWindow } from "@/core/domain/market/candles";
import type { Candle, MarketTicker, Timeframe } from "@/core/domain/models";
import { createBitunixPacer } from "@/infrastructure/market-data/bitunix-pacer";
import { exchangeNumber, requestExchangeJson } from "@/infrastructure/market-data/exchange-http";

const baseUrl = "https://fapi.bitunix.com";
const label = "Bitunix";
const pageSize = 200;
const intervals: Record<Timeframe, string> = { "15m": "15m", "1H": "1h", "4H": "4h", "1D": "1d" };
const intervalMs: Record<Timeframe, number> = { "15m": 900_000, "1H": 3_600_000, "4H": 14_400_000, "1D": 86_400_000 };
type Fields = Record<string, unknown>;
const thousandTokenPairs = new Set(["SHIBUSDT", "PEPEUSDT", "LUNCUSDT", "BONKUSDT", "FLOKIUSDT"]);

export function contractSymbol(symbol: string): string {
  return thousandTokenPairs.has(symbol) ? `1000${symbol}` : symbol;
}

function canonicalSymbol(symbol: string): string {
  const base = symbol.slice(4);
  return symbol.startsWith("1000") && thousandTokenPairs.has(base) ? base : symbol;
}

export function priceScale(symbol: string): number {
  return thousandTokenPairs.has(symbol) ? 1_000 : 1;
}
// Next can compile separate handler and instrumentation bundles in the same
// process. They share a quota, prepared histories and one pacing clock.
interface BitunixCache {
  recentWindows: Map<string, { bucket: number; candles: Candle[] }>;
  failedWindows: Map<string, number>;
  minuteWindows: Map<string, Candle[]>;
  precision: Map<string, number>;
  fourHourReady: boolean;
  waitForSlot: ReturnType<typeof createBitunixPacer>;
}
const shared = globalThis as typeof globalThis & { coinSecretBitunix?: BitunixCache };
const cache: BitunixCache = shared.coinSecretBitunix ??= {
  recentWindows: new Map(), failedWindows: new Map(), minuteWindows: new Map(), precision: new Map(), fourHourReady: false,
  waitForSlot: createBitunixPacer(),
};
const { recentWindows, failedWindows, minuteWindows } = cache;
const recentWindowCapacity = 900;

// The Node scanner checkpoints closed bars only. A disk read must never
// replace newer in-process history or supply the open candle.
export function closedBitunixWindow(symbol: string, timeframe: Timeframe, count: number, end: number) {
  const current = recentWindows.get(`${symbol}:${timeframe}`);
  if (!current || current.bucket * intervalMs[timeframe] !== end * 1000 || current.candles.length < count) return;
  return current.candles.slice(-count);
}

export function seedBitunixWindow(symbol: string, timeframe: Timeframe, end: number, candles: Candle[]) {
  const step = intervalMs[timeframe] / 1000;
  const bucket = end / step;
  if (!Number.isSafeInteger(bucket) || end * 1000 > Date.now() || !candles.length ||
    !isCompleteCandleWindow(candles, candles.length, step, end)) return false;
  const key = `${symbol}:${timeframe}`;
  const current = recentWindows.get(key);
  if (current && current.bucket >= bucket) return false;
  if (!current && recentWindows.size >= recentWindowCapacity) return false;
  recentWindows.set(key, { bucket, candles });
  return true;
}
export function setFourHourReady() { cache.fourHourReady = true; }

export function recordWindowRead(symbol: string, timeframe: Timeframe, ready: boolean) {
  const key = `${symbol}:${timeframe}`;
  if (ready) failedWindows.delete(key);
  else {
    if (failedWindows.size >= recentWindowCapacity) failedWindows.delete(failedWindows.keys().next().value!);
    failedWindows.set(key, Date.now() + 120_000);
  }
}

async function request(path: string, signal?: AbortSignal, foreground = false): Promise<Fields[]> {
  const result = await requestExchangeJson<{ code: number; data: Fields[] }>(
    baseUrl, `/api/v1/futures/market/${path}`, label, signal,
    () => cache.waitForSlot(foreground, signal),
  );
  if (result.code !== 0 || !Array.isArray(result.data)) throw new Error(`Bitunix market error ${result.code}`);
  return result.data;
}

function number(row: Fields, key: string) {
  return exchangeNumber(row[key], key, label);
}

function toTicker(row: Fields, symbol: string): MarketTicker {
  const scale = priceScale(symbol);
  const previous = number(row, "open") / scale;
  const lastPrice = exchangeNumber(row.lastPrice ?? row.last, "lastPrice", label) / scale;
  if (previous <= 0 || lastPrice <= 0) throw new Error("Invalid Bitunix ticker prices");
  return {
    symbol,
    lastPrice,
    priceChange: lastPrice - previous,
    priceChangePercent: (lastPrice / previous - 1) * 100,
    highPrice: number(row, "high") / scale,
    lowPrice: number(row, "low") / scale,
    quoteVolume: number(row, "quoteVol"),
    volume: number(row, "baseVol") * scale,
  };
}

async function readKlines(
  query: KlineQuery,
  limit: number,
  { interval = intervals[query.timeframe], closedBefore, foreground = false }:
    { interval?: string; closedBefore?: number; foreground?: boolean } = {},
): Promise<Candle[]> {
  const scale = priceScale(query.symbol);
  const candles = new Map<number, Candle>();
  let endTime = query.endTime === undefined ? closedBefore : Math.floor(query.endTime) + 1;
  while (candles.size < limit) {
    const params = new URLSearchParams({
      symbol: contractSymbol(query.symbol),
      interval,
      limit: String(Math.min(pageSize, limit - candles.size)),
      type: "LAST_PRICE",
    });
    if (endTime !== undefined) params.set("endTime", String(endTime));
    const path = `kline?${params}`;
    let rows = await request(path, query.signal, foreground);
    // The venue can return a successful response with an empty page during
    // a live scan. Explicit historical windows can legitimately be empty.
    if (rows.length === 0 && query.startTime === undefined && query.endTime === undefined) {
      rows = await request(path, query.signal, foreground);
    }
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
        open: number(row, "open") / scale,
        high: number(row, "high") / scale,
        low: number(row, "low") / scale,
        close: number(row, "close") / scale,
        volume: number(row, "baseVol") * scale,
      });
    }
    if (!Number.isFinite(earliest) || (query.startTime !== undefined && earliest <= query.startTime)) break;
    endTime = earliest;
  }
  return [...candles.values()].sort((a, b) => a.time - b.time).slice(-limit);
}

// A chart knows every page boundary up front. Queue the pages in one pass
// through request() so scanner traffic cannot interleave a full queue between
// every 200 bars. Only accept a continuous series, including the page seams.
async function readChartWindow(query: KlineQuery, count: number, end: number): Promise<Candle[]> {
  const step = intervalMs[query.timeframe];
  let oldestSeen: number | undefined;
  if (count > pageSize && end >= count * step) {
    const pages = Array.from({ length: Math.ceil(count / pageSize) }, (_, index) => {
      const offset = index * pageSize;
      const size = Math.min(pageSize, count - offset);
      const before = end - offset * step;
      const read = () => readKlines({
        ...query, startTime: before - size * step, endTime: before - 1,
      }, size, { foreground: true });
      return { size, before, read };
    });
    const chunks = await Promise.all(pages.map(page => page.read()));
    query.signal?.throwIfAborted();
    const bars = chunks.slice().reverse().flat();
    if (isCompleteCandleWindow(bars, count, step / 1000, end / 1000)) return bars;
    oldestSeen = bars[0]?.time;
    // A single truncated page should not force four healthy pages through
    // the queue again. Always check the reassembled window across the seams.
    const broken = pages.flatMap(({ size, before }, i) =>
      isCompleteCandleWindow(chunks[i], size, step / 1000, before / 1000) ? [] : [i]);
    if (broken.length === 1) {
      const i = broken[0];
      chunks[i] = await pages[i].read();
      const repaired = chunks.reverse().flat();
      if (isCompleteCandleWindow(repaired, count, step / 1000, end / 1000)) return repaired;
      if (repaired.length) oldestSeen = Math.min(oldestSeen ?? Infinity, repaired[0].time);
    }
  }
  // A short listing or an inconsistent page needs the original cursor walk.
  // Never splice a partial parallel result into the chart or the shared cache.
  const bars = await readKlines(query, count, { closedBefore: end, foreground: true });
  // An empty middle page can make the cursor stop early. If we have evidence
  // of an older trade, that short suffix cannot be the start of a listing.
  if ((oldestSeen !== undefined && (!bars.length || bars[0].time > oldestSeen))
    || !isCompleteCandleWindow(bars, bars.length, step / 1000, end / 1000)) {
    throw new Error("Incomplete Bitunix chart history");
  }
  return bars;
}

export function fetchBitunixChartKlines(query: KlineQuery): Promise<Candle[]> {
  return loadKlines(query, true);
}

export function fetchBitunixKlines(query: KlineQuery): Promise<Candle[]> {
  return loadKlines(query, false);
}

async function loadKlines(query: KlineQuery, chart: boolean): Promise<Candle[]> {
  query.signal?.throwIfAborted();
  const limit = Math.max(1, Math.min(1_000, Math.floor(query.limit ?? pageSize)));
  const step = intervalMs[query.timeframe];
  // Older chart pages use an inclusive end one millisecond before the oldest bar.
  if (chart && query.startTime === undefined && query.endTime !== undefined && (query.endTime + 1) % step === 0) {
    return readChartWindow(query, limit, query.endTime + 1);
  }
  if (query.startTime !== undefined || query.endTime !== undefined) return readKlines(query, limit);

  const key = `${query.symbol}:${query.timeframe}`;
  const bucket = Math.floor(Date.now() / step);
  const read = (count: number, end: number) => chart
    ? readChartWindow(query, count, end)
    : readKlines(query, count, { closedBefore: end });
  const cached = recentWindows.get(key);
  let candles: Candle[] | undefined;
  if (cached && cached.candles.length >= limit) {
    const elapsed = bucket - cached.bucket;
    if (elapsed === 0) return cached.candles.slice(-limit);
    if (elapsed > 0 && elapsed < pageSize) {
      const updated = await read(elapsed + 1, bucket * step);
      const previous = cached.candles.at(-1);
      if (previous && updated[0]?.time === previous.time && updated.length === elapsed + 1) {
        candles = [...cached.candles.slice(0, -1), ...updated].slice(-cached.candles.length);
      }
    }
  }
  // Larger replay requests can reuse the verified recent window instead
  // of fetching the entire tape again inside the database transaction.
  if (cached && cached.bucket === bucket && cached.candles.length < limit) {
    const older = await read(limit - cached.candles.length, cached.candles[0].time * 1000);
    const extended = older.concat(cached.candles);
    if (isCompleteCandleWindow(extended, limit, step / 1000, bucket * step / 1000)) candles = extended;
  }
  candles ??= await read(limit, bucket * step);
  if (chart && !isCompleteCandleWindow(candles, candles.length, step / 1000, bucket * step / 1000)) {
    throw new Error("Inconsistent Bitunix chart window");
  }

  // Market updates can land while a shorter window is being fetched.
  // A concurrent narrow or stale response cannot evict a better cached read.
  const latest = recentWindows.get(key);
  if (isCompleteCandleWindow(candles, candles.length, step / 1_000, bucket * step / 1_000) && candles.length >= limit &&
    (!latest || latest.bucket < bucket || (latest.bucket === bucket && latest.candles.length <= candles.length))) {
    recentWindows.delete(key);
    recentWindows.set(key, { bucket, candles });
    if (recentWindows.size > recentWindowCapacity) {
      const oldest = recentWindows.keys().next().value;
      if (oldest !== undefined) recentWindows.delete(oldest);
    }
  }
  return candles.slice(-limit);
}

export async function fetchBitunixUsdtSymbols(signal?: AbortSignal): Promise<string[]> {
  const rows = await request("trading_pairs", signal);
  const symbols = new Set<string>();
  for (const row of rows) {
    if (row.quote !== "USDT" || row.symbolStatus !== "OPEN" || typeof row.symbol !== "string"
      || !/^[A-Z0-9]{1,16}USDT$/.test(row.symbol)) continue;
    const symbol = canonicalSymbol(row.symbol);
    if (contractSymbol(symbol) !== row.symbol) continue;
    symbols.add(symbol);
    const decimals = Number(row.quotePrecision);
    if (row.quotePrecision != null && Number.isSafeInteger(decimals) && decimals >= 0 && decimals <= 12) {
      cache.precision.set(symbol, decimals + (priceScale(symbol) === 1000 ? 3 : 0));
    }
  }
  return [...symbols];
}

// All scanner tails start on a 15m, 1H or 4H boundary. A wider window can
// already contain a shorter tail, or just the new minutes of an older one.
// Check fixed keys, not the entire history cache for every active setup.
function coveredMinutes(symbol: string, start: number, end: number) {
  for (const step of [900, 3600, 14400]) {
    const base = start - start % step;
    const bars = minuteWindows.get(`${symbol}:${base}`);
    if (bars && base + bars.length * 60 >= end) {
      return bars.slice((start - base) / 60, (end - base) / 60);
    }
  }
}

type MinuteRead = { start: number; end: number; result: Promise<Candle[]> };
const minuteReads = new WeakMap<AbortSignal, Map<string, MinuteRead>>();
const noCallerSignal = new AbortController().signal;

// Never request the forming candle as evidence. Only share in-flight reads
// within one cancellation scope. Completed candles can be reused by everyone.
export async function fetchBitunixMinutes(symbol: string, start: number, end: number, signal?: AbortSignal): Promise<Candle[]> {
  signal?.throwIfAborted();
  if (![start, end].every((t) => Number.isSafeInteger(t) && t % 60 === 0)
    || start < 0 || end <= start || end - start > 14400 || end * 1000 > Date.now()) throw new Error("Invalid minute window");
  const key = `${symbol}:${start}`;
  const cached = minuteWindows.get(key);
  const count = (end - start) / 60;
  if (cached && cached.length >= count) return cached.slice(0, count);
  const offset = cached?.length ?? 0;
  const from = start + offset * 60;
  function complete(suffix: Candle[]) {
    signal?.throwIfAborted();
    // A carried open valid in the original window must also agree with
    // the preceding close of this particular replay.
    if (!isCompleteCandleWindow(suffix, count - offset, 60, end, cached?.at(-1)?.close)) return [];
    const bars = cached ? cached.concat(suffix) : suffix;
    const latest = minuteWindows.get(key);
    if (!latest && minuteWindows.size >= 768) minuteWindows.delete(minuteWindows.keys().next().value!);
    if (!latest || latest.length < bars.length) minuteWindows.set(key, bars);
    return bars;
  }
  const scope = signal ?? noCallerSignal;
  const pending = minuteReads.get(scope) ?? new Map<string, MinuteRead>();
  const active = pending.get(symbol);
  let covered = coveredMinutes(symbol, from, end);
  if (!covered && active && active.start <= from && active.end >= end) {
    const bars = await active.result;
    if (!bars.length) return [];
    covered = bars.slice((from - active.start) / 60, (end - active.start) / 60);
  }
  if (covered) {
    const joined = complete(covered);
    if (joined.length) return joined;
    // A mismatch at a carried open needs a fresh suffix from the venue.
    // Never keep retrying the same incompatible cache entries forever.
  }
  const result = readKlines({
    symbol, timeframe: "15m", startTime: from * 1000, endTime: end * 1000 - 1, signal,
  }, count - offset, { interval: "1m" }).then(complete);
  const read = { start, end, result };
  minuteReads.set(scope, pending);
  pending.set(symbol, read);
  try { return await result; }
  finally { if (pending.get(symbol) === read) pending.delete(symbol); }
}

async function readTicker(symbol: string, signal?: AbortSignal, foreground = false) {
  const contract = contractSymbol(symbol);
  const rows = await request(`tickers?symbols=${encodeURIComponent(contract)}`, signal, foreground);
  const row = rows.find((item) => item.symbol === contract);
  if (!row) throw new Error(`No Bitunix ticker for ${symbol}`);
  return toTicker(row, symbol);
}

export function fetchBitunixChartTicker(symbol: string, signal?: AbortSignal) {
  return readTicker(symbol, signal, true);
}

export const bitunixMarketData: MarketDataPort = {
  orderPriceDecimals: symbol => cache.precision.get(symbol),
  fetchMinutes: fetchBitunixMinutes,
  unavailableWindow: (symbol, timeframe) => (failedWindows.get(`${symbol}:${timeframe}`) ?? 0) > Date.now(),
  get supportsFourHourScan() { return cache.fourHourReady; },
  fetchKlines: fetchBitunixKlines,
  fetchTicker24h: readTicker,
  async fetchTickers24h(symbols, signal) {
    if (symbols.length === 0) return [];
    const wanted = new Map(symbols.map((symbol) => [contractSymbol(symbol), symbol]));
    const rows = await request("tickers", signal);
    return rows.flatMap((row) => {
      const symbol = wanted.get(String(row.symbol));
      if (!symbol) return [];
      try {
        return [toTicker(row, symbol)];
      } catch {
        return [];
      }
    });
  },
};
