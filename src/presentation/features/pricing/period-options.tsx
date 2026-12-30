import type { ReactNode } from "react";
import { Check, Crown, Info, Layers3 } from "lucide-react";
import { BILLING_PERIODS, formatMoney, savingsPercent, type BillingPeriod, type BillingQuote } from "@/core/domain/billing/plans";
import { useT, type Translate } from "@/presentation/hooks/use-translate";
import { Tooltip } from "@/presentation/ui/tooltip";

export function billingNote(t: Translate, period: BillingPeriod, quote: BillingQuote | null) {
  if (!quote) return t("pricing.unavailable");
  if (period === "monthly") return t("pricing.billedMonthly");
  return t(period === "annual" ? "pricing.billedAnnual" : "pricing.billedSix", { total: formatMoney(quote.total) });
}

interface OptionsProps {
  period: BillingPeriod;
  quotes: Record<BillingPeriod, BillingQuote | null>;
  onSelect: (period: BillingPeriod) => void;
  disabled?: boolean;
}

function PeriodOptions({ period, quotes, onSelect, disabled }: OptionsProps) {
  const { t } = useT();
  return (
    <div role="group" aria-label={t("pricing.periodGroup")} className="grid gap-2 @min-[48rem]:grid-cols-3 @min-[48rem]:gap-3">
      {BILLING_PERIODS.map(option => {
        const quote = quotes[option];
        const savings = savingsPercent(option);
        const active = period === option;
        return (
          <button
            key={option}
            type="button"
            disabled={disabled || !quote}
            aria-pressed={active}
            onClick={() => onSelect(option)}
            className={`relative grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 rounded-2xl border px-3.5 py-3 text-left transition-colors disabled:cursor-not-allowed @min-[48rem]:p-4 ${
              active ? "border-accent-blue bg-accent-blue/10 ring-1 ring-accent-blue" : "border-border bg-surface hover:border-accent-blue/70"
            }`}
          >
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold">
              {t(`pricing.period.${option}`)}
              {quote && savings > 0 && (
                <span className={option === "annual" ? "rounded-md bg-[#355cda] px-2 py-1 text-xs text-white" : "text-xs text-accent-2"}>
                  {t("pricing.savings", { percent: savings })}{option === "annual" && " · " + t("pricing.best")}
                </span>
              )}
            </span>
            <span className={`flex size-5 items-center justify-center rounded-full border ${active ? "border-[#355cda] bg-[#355cda] text-white" : "border-border-strong"}`}>
              {active && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
            </span>
            {quote && (
              <span className="col-span-2 flex flex-wrap items-baseline gap-x-1 text-xl font-bold tabular-nums tracking-tight @min-[48rem]:mt-2">
                {formatMoney(quote.perMonth)}
                <span className="text-sm font-medium tracking-normal text-muted">{t("pricing.perMonth")}</span>
              </span>
            )}
            <span className="col-span-2 text-[13px] leading-snug text-muted">{billingNote(t, option, quote)}</span>
          </button>
        );
      })}
    </div>
  );
}

export const freeActionClass = "inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border-strong px-4 py-2.5 text-center text-sm font-bold transition-colors hover:bg-surface-3";
export const proActionClass = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-center text-sm font-bold text-white transition-colors hover:bg-[#4167e3] disabled:opacity-60";

export function PlanChooser({ freeAction, proAction, ...options }: OptionsProps & { freeAction: ReactNode; proAction: ReactNode }) {
  const { t } = useT();
  const { period, quotes } = options;
  const quote = quotes[period];
  return (
    <div className="@container mt-6">
      <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <h2>{t("pricing.periodGroup")}</h2>
        <Tooltip content={t("pricing.periodHint")}><Info className="size-4" aria-hidden /></Tooltip>
      </div>
      <PeriodOptions {...options} />
      <div className="mt-4 grid gap-3 @min-[38rem]:grid-cols-2">
        {(["free", "pro"] as const).map(tier => {
          const pro = tier === "pro";
          const Icon = pro ? Crown : Layers3;
          return (
            <section
              key={tier}
              className={`flex min-w-0 flex-col rounded-2xl border p-5 @min-[48rem]:p-6 ${
                pro ? "border-accent-blue/50 bg-linear-to-br from-accent-blue/15 via-surface to-surface" : "border-border bg-surface"
              }`}
            >
              <h3 className="flex items-center gap-2.5 text-xl font-bold">
                <span className={`grid size-10 place-items-center rounded-xl ${pro ? "bg-[#355cda] text-white" : "bg-surface-3 text-foreground"}`}>
                  <Icon className="size-5" aria-hidden />
                </span>
                {t(`common.${tier}`)}
              </h3>
              <div className="mt-4" aria-live={pro ? "polite" : undefined} aria-atomic>
                <p key={pro ? period : tier} className="animate-fade flex flex-wrap items-baseline gap-x-1 text-[clamp(1.75rem,4cqi,2.25rem)] font-bold tracking-tight tabular-nums">
                  {pro ? (quote ? formatMoney(quote.perMonth) : "—") : formatMoney(0)}
                  {pro && quote && <span className="text-sm font-medium tracking-normal text-muted">{t("pricing.perMonth")}</span>}
                </p>
                <p className="text-[13px] text-muted">{pro ? billingNote(t, period, quote) : t("pricing.forever")}</p>
              </div>
              <p className="mt-4 flex-1 border-t border-border pt-4 text-sm leading-relaxed text-muted">
                {t(pro ? "pricing.proBlurb" : "pricing.freeBlurb")}
              </p>
              <div className="mt-5">{pro ? proAction : freeAction}</div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
