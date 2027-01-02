import { traceSetupLifecycle, type SetupPlan } from "@/core/domain/analysis/setup-lifecycle";
import { isValidCandle } from "@/core/domain/market/candles";
import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import type { Candle, Timeframe } from "@/core/domain/models";

function levels(bar: Candle, plan: SetupPlan) {
  const long = plan.direction === "long";
  return {
    touches: bar.low <= plan.entry && bar.high >= plan.entry,
    beyond: long ? bar.high < plan.entry : bar.low > plan.entry,
    stop: long ? bar.low <= plan.stopLoss : bar.high >= plan.stopLoss,
    first: long ? bar.high >= plan.target1 : bar.low <= plan.target1,
    second: long ? bar.high >= plan.target2 : bar.low <= plan.target2,
  };
}

/**
 * Coarse bar opens (epoch seconds) that can change the order of events.
 * At most three windows: publication, first possible fill, competing exits.
 * The publication bar may contain only pre-order wicks, so consider both a
 * pending and an already filled plan until the first full bar decides it.
 */
export function evidenceWindows(
  candles: Candle[], plan: SetupPlan, publishedAt: number, timeframe: Timeframe,
): number[] {
  const step = TIMEFRAME_SECONDS[timeframe];
  const windows: number[] = [];
  let pending = true;
  let possiblyFilled = false;
  for (const bar of candles) {
    if (bar.time + step <= publishedAt) continue;
    const { touches, beyond, stop, first, second } = levels(bar, plan);
    if (bar.time < publishedAt) {
      if (touches || beyond || first) windows.push(bar.time);
      possiblyFilled = touches;
      continue;
    }
    // A coarse wick can hide a full minute gapping through the order before
    // price returned to it. Recheck even an isolated first touch so that
    // closing the coarse bar cannot reverse a live cancellation.
    if ((pending && touches) || (possiblyFilled && first && stop)) {
      windows.push(bar.time);
    }
    if (pending && touches) possiblyFilled = true;
    if (touches || beyond || first) pending = false;
    if (stop || second || (!pending && !possiblyFilled)) break;
  }
  return windows;
}

function straddlesDecision(minute: Candle, plan: SetupPlan, publishedAt: number) {
  if (minute.time >= publishedAt || minute.time + 60 <= publishedAt) return false;
  const { touches, beyond, first } = levels(minute, plan);
  return touches || beyond || first;
}

function unambiguous(tape: Candle[], plan: SetupPlan, publishedAt: number): Candle[] | null {
  // Minute OHLC still cannot tell which of two competing levels came first.
  // Only test the actual fill/exit, since a later retest is not another entry.
  const life = traceSetupLifecycle(tape, plan, 0, tape[tape.length - 1].close, publishedAt);
  if (life.filledIndex !== null) {
    const fill = tape[life.filledIndex];
    if (levels(fill, plan).first) return null;
    // If the first trade opened through the limit, the wick at the stop
    // could predate the return to entry. Neither sequence is established.
    const openedPastEntry = plan.direction === "long" ? fill.open < plan.entry : fill.open > plan.entry;
    if (openedPastEntry && life.stopIndex === life.filledIndex) return null;
  }
  if (life.stopIndex !== null && levels(tape[life.stopIndex], plan).second) return null;
  return tape;
}

/** Caller bounds the tail to [last coarse close, current minute open). */
export function appendVerifiedMinutes(
  history: Candle[], tail: Candle[], plan: SetupPlan, publishedAt: number,
): Candle[] | null {
  if (!history.length || !Number.isFinite(publishedAt)) return null;
  if (!tail.length) return history;
  const gap = tail[0].time - history[history.length - 1].time;
  // The prior window may itself have been expanded to minutes.
  if (gap !== 60 && !Object.values(TIMEFRAME_SECONDS).includes(gap)) return null;
  if (tail.some((minute, i) => !isValidCandle(minute, i ? tail[i - 1].close : history[history.length - 1].close)
    || straddlesDecision(minute, plan, publishedAt)
    || (i > 0 && minute.time - tail[i - 1].time !== 60))) return null;
  return unambiguous(history.concat(tail), plan, publishedAt);
}

/**
 * Replace only the decision bars with complete, matching 1m data from the
 * same feed. Use this tape for replay/archiving, never for the chart grid.
 * Null means the caller must defer the decision, not guess a fill or exit.
 */
export function verifiedHistory(
  candles: Candle[], plan: SetupPlan, publishedAt: number, timeframe: Timeframe, minutes: Candle[],
): Candle[] | null {
  const evidence = inspectHistory(candles, plan, publishedAt, timeframe, minutes);
  return Array.isArray(evidence) ? evidence : null;
}

/** A publication-minute overlap can leave the result unknowable even
 * after every possible path has ended. It is never proof of a fill or exit. */
export function inspectHistory(
  candles: Candle[], plan: SetupPlan, publishedAt: number, timeframe: Timeframe, minutes: Candle[],
): Candle[] | null | "closed-unresolved" {
  const step = TIMEFRAME_SECONDS[timeframe];
  if (!Number.isFinite(publishedAt) || !candles.length || candles[0].time > publishedAt) return null;
  if (candles.some((bar, index) => bar.time + step > publishedAt &&
    (!isValidCandle(bar, candles[index - 1]?.close) || (index > 0 && bar.time - candles[index - 1].time !== step)))) return null;

  const windows = new Set(evidenceWindows(candles, plan, publishedAt, timeframe));
  if (!windows.size) return candles;
  const byTime = new Map(minutes.map((minute) => [minute.time, minute]));
  if (byTime.size !== minutes.length) return null;
  const tape: Candle[] = [];
  let publicationOverlap = false;
  for (const bar of candles) {
    if (!windows.has(bar.time)) {
      tape.push(bar);
      continue;
    }
    let high = -Infinity;
    let low = Infinity;
    for (let time = bar.time; time < bar.time + step; time += 60) {
      const minute = byTime.get(time);
      if (!minute || !isValidCandle(minute, tape.at(-1)?.close)) return null;
      if (time === bar.time && minute.open !== bar.open) return null;
      if (time + 60 === bar.time + step && minute.close !== bar.close) return null;
      if (straddlesDecision(minute, plan, publishedAt)) publicationOverlap = true;
      high = Math.max(high, minute.high);
      low = Math.min(low, minute.low);
      tape.push(minute);
    }
    if (high !== bar.high || low !== bar.low) return null;
  }

  if (publicationOverlap) {
    // Require an entire subsequent closed bar on the far side of SL or TP2.
    // An unfilled order is no longer valid there, and an open trade has
    // already exited. A wick, live quote or missing minute is insufficient.
    const long = plan.direction === "long";
    if (!(long ? plan.stopLoss < plan.entry && plan.entry < plan.target1 && plan.target1 < plan.target2
      : plan.stopLoss > plan.entry && plan.entry > plan.target1 && plan.target1 > plan.target2)) return null;
    const beyondExit = candles.some(bar => bar.time > publishedAt && bar.volume > 0 && (long
      ? bar.high < plan.stopLoss || bar.low > plan.target2
      : bar.low > plan.stopLoss || bar.high < plan.target2));
    return beyondExit ? "closed-unresolved" : null;
  }
  return unambiguous(tape, plan, publishedAt);
}
