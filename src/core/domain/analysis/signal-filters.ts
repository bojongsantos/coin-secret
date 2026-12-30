import type { MarketExchange } from "@/core/domain/market/exchange";
import type { SetupDirection } from "@/core/domain/models";

export const NEAR_ENTRY_PERCENT = 1;
export type SignalFilter = "all" | "ready" | "near" | "running" | "target";

interface Signal {
  symbol: string;
  exchange?: MarketExchange | null;
  status: string;
  verificationPending?: boolean;
  direction: SetupDirection;
  entry: number;
  target1?: number;
  lastPrice?: number;
}

/** A tick can invalidate the offer immediately, but never prove a fill or exit. */
export function needsQuoteVerification(
  plan: Pick<Signal, "status" | "direction" | "entry"> & { stopLoss: number; target1: number; target2: number },
  price: number,
): boolean {
  if (!Number.isFinite(price) || price <= 0) return false;
  const long = plan.direction === "long";
  if (plan.status === "Limit Order") {
    return long ? price <= plan.entry || price >= plan.target1 : price >= plan.entry || price <= plan.target1;
  }
  if (!["Filled", "Running", "Target 1 reached"].includes(plan.status)) return false;
  const target = plan.status === "Target 1 reached" ? plan.target2 : plan.target1;
  return long ? price <= plan.stopLoss || price >= target : price >= plan.stopLoss || price <= target;
}

interface Quote {
  symbol: string;
  exchange?: MarketExchange | null;
  price: number;
}

/** Pending orders must still be on the approach side of their original entry. */
export function entryDistancePercent(hit: Signal, market: readonly Quote[]): number | null {
  if (hit.status !== "Limit Order" || hit.verificationPending || !hit.exchange || !Number.isFinite(hit.entry) || hit.entry <= 0) return null;
  const price = hit.lastPrice ?? market.find((row) => row.symbol === hit.symbol && row.exchange === hit.exchange)?.price;
  if (price === undefined || !Number.isFinite(price) || price <= 0) return null;
  if (hit.target1 !== undefined && (!Number.isFinite(hit.target1) || hit.target1 <= 0 ||
    (hit.direction === "long" ? price >= hit.target1 : price <= hit.target1))) return null;
  const distance = hit.direction === "long" ? price - hit.entry : hit.entry - price;
  return distance > 0 ? distance / hit.entry * 100 : null;
}

export function filterSignals<T extends Signal>(hits: T[], filter: SignalFilter, market: readonly Quote[]): T[] {
  if (filter === "all") return hits;
  return hits.filter((hit) => {
    if (hit.verificationPending) return false;
    if (filter === "running") return hit.status === "Filled" || hit.status === "Running";
    if (filter === "target") return hit.status === "Target 1 reached";
    const gap = entryDistancePercent(hit, market);
    return gap !== null && (filter === "ready" || gap <= NEAR_ENTRY_PERCENT + 1e-10);
  });
}
