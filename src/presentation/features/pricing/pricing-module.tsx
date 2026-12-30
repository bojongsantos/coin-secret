"use client";

import { PlanChooser, freeActionClass, proActionClass } from "@/presentation/features/pricing/period-options";
import { PublicLinks } from "@/presentation/features/legal/public-links";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CircleCheck, ListFilter, Loader2 } from "lucide-react";
import { PLAN_CAPABILITIES } from "@/core/domain/access/plan-catalog";
import {
  type BillingQuote,
  type BillingPeriod,
} from "@/core/domain/billing/plans";
import type { SubscriptionPlan } from "@/core/domain/identity";
import { useT, type Translate } from "@/presentation/hooks/use-translate";
import { Reveal } from "@/presentation/ui/reveal";
import { domainMessageKey } from "@/shared/i18n/messages";

interface PricingModuleProps {
  initialPeriod: BillingPeriod;
  authenticated: boolean;
  plan: SubscriptionPlan | null;
  periodEnd: string | null;
  quotes: Record<BillingPeriod, BillingQuote | null>;
}

/** A capability's qualifier, in the reader's language, or `true` for a plain yes. */
function qualifier(t: Translate, value: string | true, fallback: string): string | true {
  if (value === true) return true;
  const key = domainMessageKey("capability", value === "Terbatas" ? "limited" : "full");
  return key ? t(key) : fallback;
}

export function PricingModule({ initialPeriod, authenticated, plan, periodEnd, quotes }: PricingModuleProps) {
  const { t, locale } = useT();
  const [period, setPeriod] = useState<BillingPeriod>(initialPeriod);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quote = quotes[period];
  const isPro = plan === "PREMIUM";
  const dateFormatter = new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  const rows = PLAN_CAPABILITIES.map((capability) => {
    const key = domainMessageKey("capability", capability.id);
    const name = key ? t(key) : capability.label;
    return {
      id: capability.id,
      name,
      free: qualifier(t, capability.free, capability.label),
      pro: qualifier(t, capability.pro, capability.label),
    };
  });

  async function checkout() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period }),
      });
      const payload = (await response.json()) as {
        redirectUrl?: string;
        error?: { message?: string };
      };
      if (!response.ok || !payload.redirectUrl) {
        setError(payload.error?.message ?? t("pricing.checkoutFailed"));
        return;
      }
      window.location.href = payload.redirectUrl;
    } catch {
      setError(t("pricing.checkoutOffline"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="cs-panel px-3 py-6 sm:p-6 xl:p-9">
      <div className="mx-auto max-w-6xl">
        <Reveal as="header" className="text-center">
          <h1 className="text-balance text-[clamp(1.625rem,3.5vw,2.25rem)] font-bold leading-tight tracking-tight">
            {t("pricing.title")}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-pretty text-sm leading-relaxed text-muted">
            {t("pricing.subhead")}
          </p>
        </Reveal>

        <PlanChooser
          period={period}
          quotes={quotes}
          disabled={loading}
          onSelect={next => {
            setPeriod(next);
            setError(null);
          }}
          freeAction={
            authenticated ? (
              <p className="rounded-xl border border-border bg-surface-2 px-4 py-3 text-center text-sm font-semibold text-muted">
                {isPro ? t("pricing.includedInPro") : t("pricing.currentPlan")}
              </p>
            ) : (
              <Link href="/register" className={freeActionClass}>
                {t("pricing.startFree")}
              </Link>
            )
          }
          proAction={
            isPro ? (
              <div className="flex flex-wrap items-center justify-center gap-x-2 rounded-xl border border-positive/30 bg-positive/10 px-3 py-3">
                <p className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <CircleCheck className="size-4 text-positive" aria-hidden />{t("pricing.proActive")}
                </p>
                {periodEnd && (
                  <p className="text-[13px] text-muted">
                    {t("pricing.activeUntil", { date: dateFormatter.format(new Date(periodEnd)) })}
                  </p>
                )}
              </div>
            ) : !quote ? (
              <Link href="/support" className={freeActionClass}>{t("pricing.support")}</Link>
            ) : !authenticated ? (
              <Link href={"/login?next=" + encodeURIComponent("/pricing?period=" + period)} className={proActionClass}>
                {t("pricing.signInToSubscribe")} <ArrowRight className="size-4 shrink-0" aria-hidden />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => void checkout()}
                disabled={loading}
                aria-label={t("pricing.subscribe")}
                aria-busy={loading}
                className={proActionClass}
              >
                {loading
                  ? <Loader2 className="size-5 animate-spin" aria-hidden />
                  : <>{t("pricing.subscribe")} <ArrowRight className="size-4" aria-hidden /></>}
              </button>
            )
          }
        />
        {error && <p role="alert" className="mt-3 text-center text-sm text-negative">{error}</p>}

        <Reveal as="section" className="mt-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="comparison" className="scroll-mt-28 text-xl font-bold">{t("pricing.comparison")}</h2>
            <button
              type="button"
              aria-pressed={differencesOnly}
              onClick={() => setDifferencesOnly(value => !value)}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-[13px] font-semibold transition-colors hover:border-accent-blue/60 aria-pressed:border-accent-blue aria-pressed:bg-accent-blue/15"
            >
              <ListFilter className="size-4" aria-hidden />{t("pricing.differences")}
            </button>
          </div>
          <div className="overflow-hidden rounded-2xl border border-border">
            <table aria-labelledby="comparison" className="w-full table-fixed text-center text-[13px] [overflow-wrap:anywhere] sm:text-sm [&_th]:px-1 [&_th]:py-3 [&_td]:px-1 [&_td]:py-3 sm:[&_th]:px-4 sm:[&_td]:px-4">
              <thead className="bg-surface-3">
                <tr>
                  <th scope="col" className="w-[44%] text-left">{t("pricing.benefits")}</th>
                  <th scope="col">{t("common.free")}</th>
                  <th scope="col" className="bg-accent-blue/10">{t("common.pro")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.filter(row => !differencesOnly || row.free !== row.pro).map(row => (
                  <tr key={row.id} className="border-t border-border bg-surface transition-colors hover:bg-surface-2">
                    <th scope="row" className="text-left font-medium">{row.name}</th>
                    {(["free", "pro"] as const).map(tier => (
                      <td key={tier} className={tier === "pro" ? "bg-accent-blue/5 font-semibold" : "text-muted"}>
                        {row[tier] === true ? (
                          <>
                            <Check className="mx-auto size-4 text-positive" aria-hidden />
                            <span className="sr-only">{t("pricing.included")}</span>
                          </>
                        ) : row[tier]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
        <footer><PublicLinks /></footer>
      </div>
    </div>
  );
}
