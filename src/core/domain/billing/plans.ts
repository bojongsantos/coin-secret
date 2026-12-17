export type BillingPeriod = "monthly" | "sixMonth" | "annual";
export const BILLING_PERIODS: readonly BillingPeriod[] = ["monthly", "sixMonth", "annual"];

export interface BillingPlan {
  id: BillingPeriod;
  label: string;
  months: number;
  totalIdr: number;
  days: number;
}

export interface BillingQuote {
  currency: "IDR";
  total: number;
  perMonth: number;
}

const PLANS: Record<BillingPeriod, BillingPlan> = {
  monthly: { id: "monthly", label: "Bulanan", months: 1, totalIdr: 99_000, days: 30 },
  sixMonth: { id: "sixMonth", label: "6 Bulan", months: 6, totalIdr: 499_000, days: 180 },
  annual: { id: "annual", label: "Tahunan", months: 12, totalIdr: 899_000, days: 365 },
};

export function billingPlan(period: BillingPeriod): BillingPlan {
  return PLANS[period];
}

// Only the monthly headline is rounded. Checkout always uses the full period total.
export function billingQuote(period: BillingPeriod, provider: string): BillingQuote | null {
  if (!["midtrans", "nowpayments", "nowpayments-sandbox"].includes(provider)) return null;
  const { totalIdr: total, months } = PLANS[period];
  return { currency: "IDR", total, perMonth: Math.round(total / months / 1000) * 1000 };
}

export function formatMoney(amount: number): string {
  return "Rp" + amount.toLocaleString("id-ID", { maximumFractionDigits: 0 });
}

export function isBillingPeriod(value: unknown): value is BillingPeriod {
  return typeof value === "string" && (BILLING_PERIODS as readonly string[]).includes(value);
}

export function savingsPercent(period: BillingPeriod): number {
  const plan = PLANS[period];
  return Math.round(100 * (1 - plan.totalIdr / (PLANS.monthly.totalIdr * plan.months)));
}
