import type { Candle } from "@/core/domain/models";

/** Bitunix may carry the previous close as the next open across a gap.
 * Keep the actual traded range intact. Widening it to the open fabricates touches.
 * null is reserved for the leading edge of a fetched slice. Replay checks
 * that edge against its predecessor before using it to decide an outcome. */
export function isValidCandle(bar: Candle, previousClose?: number | null): boolean {
  return Number.isSafeInteger(bar.time) && [bar.open, bar.close, bar.low, bar.high, bar.volume].every(Number.isFinite)
    && bar.volume >= 0 && bar.open > 0 && bar.low > 0 && bar.low <= bar.close && bar.close <= bar.high
    && ((bar.low <= bar.open && bar.open <= bar.high) || previousClose === null || bar.open === previousClose);
}

/** Expected closed candles, oldest first, through an exclusive epoch-second end. */
export function isCompleteCandleWindow(
  bars: readonly Candle[], count: number, step: number, end: number, previousClose: number | null = null,
): boolean {
  return bars.length === count && bars.every((bar, i) =>
    bar.time === end - (count - i) * step && isValidCandle(bar, i ? bars[i - 1].close : previousClose));
}

/**
 * Merges candle batches into a single ascending, duplicate-free series.
 * Later batches win on conflict, so live data always overrides the historical
 * copy of the same bar.
 */
export function mergeCandleSeries(...batches: readonly (readonly Candle[])[]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const batch of batches) {
    for (const candle of batch) byTime.set(candle.time, candle);
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/**
 * Keeps only the bars strictly older than `boundary`.
 *
 * A history request covers a whole range, so its newest pages overlap the
 * window already on screen. Concatenating the two without trimming produces a
 * series that steps backwards in the middle, which a chart rejects outright.
 */
export function olderThan(batch: readonly Candle[], boundary: number): Candle[] {
  if (!Number.isFinite(boundary)) return batch.slice();
  return batch.filter((candle) => candle.time < boundary);
}

/**
 * Replaces the tail of a series with a freshly fetched batch of recent bars.
 *
 * Used for the REST poll, whose response is authoritative for every bar it
 * covers — including the one that closed since the last poll, which a
 * tail-only update would leave holding a stale close. Bars older than the
 * batch are left untouched, so this costs one pass rather than a re-sort of
 * a series that may hold hundreds of thousands of candles.
 */
export function applyRecentCandles(
  series: readonly Candle[],
  recent: readonly Candle[],
): Candle[] {
  if (recent.length === 0) return series.slice();
  const oldest = recent[0].time;
  let cut = series.length;
  while (cut > 0 && series[cut - 1].time >= oldest) cut--;
  return [...series.slice(0, cut), ...recent];
}

/**
 * Applies a live update to the tail of a series: it either refreshes the bar
 * still forming or starts the next one. An update older than the last bar is
 * ignored so a late websocket frame cannot rewrite settled history.
 */
export function upsertLatestCandle(series: readonly Candle[], latest: Candle): Candle[] {
  if (series.length === 0) return [latest];
  const last = series[series.length - 1];
  if (latest.time < last.time) return series.slice();
  if (latest.time === last.time) {
    const next = series.slice();
    next[next.length - 1] = latest;
    return next;
  }
  return [...series, latest];
}
