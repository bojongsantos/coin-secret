import type { ActiveSetup } from "@/core/application/ports/active-setup-port";
import type { MarketDataPort } from "@/core/application/ports/market-data-port";
import { appendVerifiedMinutes, evidenceWindows, inspectHistory } from "@/core/domain/analysis/setup-evidence";
import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import type { Candle } from "@/core/domain/models";

type Plan = Pick<ActiveSetup, "symbol" | "publishedAt" | "timeframe" | "direction" | "entry" | "stopLoss" | "target1" | "target2">;

/** Empty tape deliberately defers a decision. The dashboard retains the
 * last persisted plan. Chart candles are never mutated by the finer replay. */
export async function verifiedHistory(source: MarketDataPort, history: Candle[], plan: Plan, signal?: AbortSignal): Promise<Candle[]> {
  const tape = await inspectPublishedHistory(source, history, plan, signal);
  return Array.isArray(tape) ? tape : [];
}

export async function inspectPublishedHistory(source: MarketDataPort, history: Candle[], plan: Plan, signal?: AbortSignal): Promise<Candle[] | "closed-unresolved"> {
  if (!source.fetchMinutes || !plan.publishedAt || !history.length) return history;
  const { publishedAt, symbol, timeframe } = plan;
  const step = TIMEFRAME_SECONDS[timeframe];
  const start = history[history.length - 1].time + step;
  const end = Math.floor(Date.now() / 60_000) * 60;
  if (start > end || end - start >= step) return [];
  const minutes: Candle[] = [];
  for (const time of evidenceWindows(history, plan, publishedAt, timeframe)) {
    minutes.push(...await source.fetchMinutes(symbol, time, time + step, signal));
  }
  const replay = inspectHistory(history, plan, publishedAt, timeframe, minutes);
  if (replay === "closed-unresolved") return replay;
  if (!replay) return [];
  if (start === end) return replay;
  const tail = await source.fetchMinutes(symbol, start, end, signal);
  if (tail.length !== (end - start) / 60 || tail.some((bar, index) => bar.time !== start + index * 60)) return [];
  return appendVerifiedMinutes(replay, tail, plan, publishedAt) ?? [];
}
