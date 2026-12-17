"use client";

import { PeriodOptions, billingNote } from "@/presentation/features/pricing/period-options";
import { PublicLinks } from "@/presentation/features/legal/public-links";

import { useState } from "react";
import Link from "next/link";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import { PLAN_CAPABILITIES } from "@/core/domain/access/plan-catalog";
import {
  type BillingQuote,
  formatMoney,
  type BillingPeriod,
} from "@/core/domain/billing/plans";
import type { SubscriptionPlan } from "@/core/domain/identity";
import type { ProviderCopy } from "@/core/domain/billing/provider-copy";
import { useT, type Translate } from "@/presentation/hooks/use-translate";
import { Reveal } from "@/presentation/ui/reveal";
import { domainMessageKey } from "@/shared/i18n/messages";

interface PricingModuleProps {
  initialPeriod: BillingPeriod;
  authenticated: boolean;
  plan: SubscriptionPlan | null;
  periodEnd: string | null;
  provider: ProviderCopy;
  quotes: Record<BillingPeriod, BillingQuote | null>;
}

/** A capability's qualifier, in the reader's language, or `true` for a plain yes. */
function qualifier(t: Translate, value: string | true, fallback: string): string | true {
  if (value === true) return true;
  const key = domainMessageKey("capability", value === "Terbatas" ? "limited" : "full");
  return key ? t(key) : fallback;
}

function PlanCard({
  name,
  blurb,
  price,
  note,
  rows,
  column,
  action,
  featured,
}: {
  name: string;
  blurb: string;
  price: string;
  note?: string;
  rows: Array<{ id: string; name: string; value: string | true }>;
  column: "free" | "pro";
  action: React.ReactNode;
  featured?: boolean;
}) {
  const { t } = useT();
  return (
    <section
      className={`cs-card cs-plan-card flex flex-col p-5 ${
        featured ? "cs-plan-pro" : ""
      }`}
    >
      <p className="text-[13px] font-semibold text-muted">{name}</p>
      <p className="mt-3 flex flex-wrap items-baseline">
        <span className="text-[clamp(26px,4vw,42px)] font-bold leading-none tracking-tight">{price}</span>
        {featured && <span className="text-[14px] font-medium text-muted-2">{t("pricing.perMonth")}</span>}
      </p>
      {note && <p className="mt-1.5 text-[11.5px] text-muted-2">{note}</p>}
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted">{blurb}</p>

      <p className="mt-10 text-[12.5px] font-semibold">{t("pricing.included")}</p>
      <ul className="mt-3 flex-1 space-y-2.5">
        {rows.map((row) => (
          <li key={row.id} className="flex items-start gap-2.5 text-[12.5px] leading-snug text-muted">
            <Check
              className={`mt-0.5 size-3.5 shrink-0 ${column === "pro" ? "text-accent-blue" : "text-positive"}`}
              aria-hidden
            />
            <span>
              {row.name}
              {row.value !== true && (
                <span className="ml-1 font-semibold text-foreground">({row.value})</span>
              )}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-7">{action}</div>
    </section>
  );
}

export function PricingModule({ initialPeriod, authenticated, plan, periodEnd, provider, quotes }: PricingModuleProps) {
  const { t, locale } = useT();
  const [period, setPeriod] = useState<BillingPeriod>(initialPeriod);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quote = quotes[period];
  const isPro = plan === "PREMIUM";
  const dateFormatter = new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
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
    <div className="cs-panel p-5 sm:p-8 xl:p-12">
      <Reveal as="header" stagger className="mx-auto max-w-2xl text-center">
        <h1 className="cs-heading-gradient text-balance text-[28px] font-bold leading-tight tracking-tight sm:text-[34px]">
          {t("pricing.headlineA")}
          <br />
          <span>{t("pricing.headlineB")}</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-[13px] leading-relaxed text-muted">
          {t("pricing.subhead")}
        </p>
      </Reveal>

      <PeriodOptions period={period} quotes={quotes} onSelect={setPeriod} disabled={loading} />

      <Reveal stagger className="mt-10 grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <PlanCard
          name={t("common.free")}
          blurb={t("pricing.freeBlurb")}
          price={formatMoney(0)}
          rows={rows.map((row) => ({ id: row.id, name: row.name, value: row.free }))}
          column="free"
          action={
            authenticated ? (
              <p className="rounded-xl border border-border bg-surface-2 px-4 py-2.5 text-center text-[12.5px] font-semibold text-muted">
                {isPro ? t("pricing.includedInPro") : t("pricing.currentPlan")}
              </p>
            ) : (
              <Link
                href="/register"
                className="block rounded-xl border border-border px-4 py-2.5 text-center text-[13px] font-bold transition-colors hover:border-border-strong"
              >
                {t("pricing.startFree")}
              </Link>
            )
          }
        />

        <PlanCard
          featured
          name={t("common.pro")}
          blurb={t("pricing.proBlurb")}
          price={quote ? formatMoney(quote.perMonth) : "—"}
          note={billingNote(t, period, quote)}
          rows={rows.map((row) => ({ id: row.id, name: row.name, value: row.pro }))}
          column="pro"
          action={
            !authenticated ? (
              <Link
                href={"/login?next=" + encodeURIComponent("/pricing?period=" + period)}
                className="block rounded-xl bg-gradient-to-r from-accent-blue to-accent px-4 py-2.5 text-center text-[13px] font-bold text-white transition-opacity hover:opacity-90"
              >
                {t("pricing.signInToSubscribe")}
              </Link>
            ) : isPro ? (
              <div className="rounded-xl border border-positive/30 bg-positive/10 px-4 py-2.5 text-center">
                <p className="text-[12.5px] font-bold text-positive">{t("pricing.proActive")}</p>
                {periodEnd && (
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {t("pricing.activeUntil", { date: dateFormatter.format(new Date(periodEnd)) })}
                  </p>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void checkout()}
                disabled={loading || !quote}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent-blue to-accent px-4 py-2.5 text-[13px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {loading && <Loader2 className="size-4 animate-spin" />}
                {t("pricing.subscribe")}
              </button>
            )
          }
        />
      </Reveal>
      {error && <p className="mt-3 text-center text-[12px] text-negative">{error}</p>}

      <Reveal as="section" className="mt-12">
        <h2 id="comparison" className="scroll-mt-28 text-[15px] font-semibold">{t("pricing.comparison")}</h2>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[520px] text-left">
            <thead className="bg-gradient-to-r from-[#38569f] to-accent-blue text-white">
              <tr className="text-[12px] font-semibold">
                <th scope="col" className="px-5 py-3.5">
                  {t("pricing.benefits")}
                </th>
                <th scope="col" className="w-32 px-5 py-3.5">
                  {t("common.free")}
                </th>
                <th scope="col" className="w-32 px-5 py-3.5">
                  {t("common.pro")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border bg-surface">
                  <td className="px-5 py-3.5 text-[12.5px]">{row.name}</td>
                  <td className="px-5 py-3.5">
                    {row.free === true ? (
                      <Check className="size-4 text-positive" aria-label={t("pricing.included")} />
                    ) : (
                      <span className="text-[12.5px] text-muted">{row.free}</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    {row.pro === true ? (
                      <Check className="size-4 text-positive" aria-label={t("pricing.included")} />
                    ) : (
                      <span className="text-[12.5px] font-semibold text-foreground">{row.pro}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>

      <Reveal
        as="section"
        className="cs-card mt-6 flex gap-3.5 p-5"
      >
        <ShieldCheck className="size-5 shrink-0 text-muted-2" />
        <div className="text-[12px] leading-relaxed text-muted">
          <p className="font-semibold text-foreground">{t("pricing.beforeYouPay")}</p>
          <p className="mt-2">
            {provider.assurance[locale]} {t("pricing.noteUpfrontPlain")} {t("pricing.noteExpiry")}{" "}
            {t("pricing.noteDisclaimer")}
          </p>
        </div>
      </Reveal>
      <footer><PublicLinks /></footer>
    </div>
  );
}
