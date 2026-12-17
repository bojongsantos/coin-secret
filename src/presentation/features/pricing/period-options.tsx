import { BILLING_PERIODS, formatMoney, savingsPercent, type BillingPeriod, type BillingQuote } from "@/core/domain/billing/plans";
import { useT, type Translate } from "@/presentation/hooks/use-translate";

export function billingNote(t: Translate, period: BillingPeriod, quote: BillingQuote | null) {
  if (!quote) return t("pricing.unavailable");
  if (period === "monthly") return t("pricing.billedMonthly");
  return t(period === "annual" ? "pricing.billedAnnual" : "pricing.billedSix", { total: formatMoney(quote.total) });
}

export function PeriodOptions({ period, quotes, onSelect, disabled }: {
  period: BillingPeriod;
  quotes: Record<BillingPeriod, BillingQuote | null>;
  onSelect: (period: BillingPeriod) => void;
  disabled?: boolean;
}) {
  const { t } = useT();
  return (
    <div role="group" aria-label={t("pricing.periodGroup")} className="mx-auto mt-9 grid max-w-4xl gap-3 lg:grid-cols-3">
      {BILLING_PERIODS.map(option => {
        const quote = quotes[option];
        const savings = savingsPercent(option);
        const active = period === option;
        return (
          <button key={option} type="button" disabled={disabled} aria-pressed={active} onClick={() => onSelect(option)}
            className={"flex flex-col items-start rounded-2xl border p-4 text-left transition-colors " + (active ? "border-accent-blue bg-accent-blue/15 ring-1 ring-accent-blue" : "border-white/15 hover:border-accent-blue/70")}>
            <span className="flex w-full flex-wrap items-center justify-between gap-1 text-sm font-semibold">
              {t(`pricing.period.${option}`)}
              {savings > 0 && <span className={option === "annual" ? "rounded-full bg-accent-blue px-2 py-1 text-[11px] text-white" : "text-xs text-positive"}>
                {t("pricing.savings", { percent: savings })}{option === "annual" && " · " + t("pricing.best")}
              </span>}
            </span>
            {quote && <span className="mt-3 text-2xl font-bold">{formatMoney(quote.perMonth)}<span className="text-xs font-normal opacity-70">{t("pricing.perMonth")}</span></span>}
            <span className="mt-1 text-xs opacity-75">{billingNote(t, option, quote)}</span>
          </button>
        );
      })}
    </div>
  );
}
