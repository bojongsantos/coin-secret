import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { ImageConfigContext } from "next/dist/shared/lib/image-config-context.shared-runtime";
import { imageConfigDefault } from "next/dist/shared/lib/image-config";
import { nextConfig } from "./hosted-next-config";
import { renderToStaticMarkup } from "react-dom/server";
import { BILLING_PERIODS, billingQuote, formatMoney, type BillingPeriod } from "@/core/domain/billing/plans";
import { PLAN_CAPABILITIES } from "@/core/domain/access/plan-catalog";
import { Sparkline } from "@/presentation/ui/sparkline";
import { PlanProvider } from "@/presentation/features/access/plan-provider";
import { buildConviction } from "@/core/domain/analysis/conviction";
import { ConvictionScoreCard } from "@/presentation/widgets/right-rail/conviction-score-card";
import { SetupPreview } from "@/presentation/features/landing/setup-preview";
import { PricingModule } from "@/presentation/features/pricing/pricing-module";

const quotes = {
  monthly: billingQuote("monthly", "midtrans"),
  sixMonth: billingQuote("sixMonth", "midtrans"),
  annual: billingQuote("annual", "midtrans"),
};

function pricing(period: BillingPeriod, plan: "FREE" | "PREMIUM" | null, prices = quotes) {
  return renderToStaticMarkup(createElement(PricingModule, {
    initialPeriod: period, quotes: prices, authenticated: !!plan, plan, periodEnd: null,
  }));
}

test("the homepage walkthrough is labelled as illustrative and exposes both directions", () => {
  // Static rendering outside the Next runtime needs the same remote logo allowlist.
  const html = renderToStaticMarkup(createElement(
    ImageConfigContext.Provider,
    { value: { ...imageConfigDefault, ...nextConfig.images } },
    createElement(SetupPreview),
  ));
  assert.match(html, /BTC logo/);
  assert.match(html, /q=90/);
  assert.match(html, /Example · 15m/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, " "), /\bLIVE\b/i);
  assert.match(html, /LONG/);
  assert.match(html, /SHORT/);
  assert.match(html, /aria-label="Price levels"/);
  assert.match(html, /TP1.*TP2.*SL/);
  assert.match(html, /Entry marks/);
});

test("each guest offer retains its rupiah quote and selection through sign-in", () => {
  for (const period of BILLING_PERIODS) {
    const html = pricing(period, null);
    assert.ok(html.includes(encodeURIComponent("/pricing?period=" + period)));
    const active = html.match(/<div [^>]*aria-live="polite"[^>]*>(.*?)<\/div>/)?.[1];
    assert.ok(active?.includes(formatMoney(quotes[period]!.perMonth)));
    if (period !== "monthly") assert.ok(active?.includes(formatMoney(quotes[period]!.total)));
    assert.equal(html.match(/scope="row"/g)?.length, PLAN_CAPABILITIES.length);
    assert.match(html, /Differences only/);
    assert.match(html, /Rp0/);
  }
});

test("only Free members with a configured quote see a checkout control", () => {
  const subscribe = /aria-label="Subscribe"/;
  assert.match(pricing("sixMonth", "FREE"), subscribe);
  const active = pricing("annual", "PREMIUM");
  assert.match(active, /Pro is active/);
  assert.doesNotMatch(active, subscribe);
  const unavailable = pricing("monthly", "FREE", { monthly: null, annual: null, sixMonth: null });
  assert.doesNotMatch(unavailable, subscribe);
  assert.doesNotMatch(unavailable, /Save \d+%/);
  assert.match(unavailable, /Contact us/);
});

test("published confidence shows the recorded score without guessed component points", () => {
  const data = buildConviction({ confidence: 84, narrowness: 0, strength: "tested", touches: 1 });
  const html = renderToStaticMarkup(createElement(
    AppRouterContext.Provider,
    { value: {} as AppRouterInstance },
    createElement(PlanProvider, null, createElement(ConvictionScoreCard, { data, loading: false })),
  ));
  assert.match(html, />84</);
  assert.match(html, /Zone Quality/);
  assert.doesNotMatch(html, />(?:\+0|\+8|-5|\+42)</);
});

test("scanner charts fit their cards and each gradient belongs to its own chart", () => {
  const html = renderToStaticMarkup(createElement("div", null,
    createElement(Sparkline, { data: [1, 1], stroke: "var(--color-positive)" }),
    createElement(Sparkline, { data: [1, 2], stroke: "var(--color-positive)" }),
  ));
  assert.equal(html.match(/width="100%"/g)?.length, 2);
  assert.equal(html.match(/preserveAspectRatio="none"/g)?.length, 2);
  const ids = [...html.matchAll(/linearGradient id="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.ok(html.includes(`fill="url(#${id})"`));
  assert.ok(html.includes('points="2.0,16.0 94.0,16.0"'));
  assert.doesNotMatch(html, /NaN|Infinity/);
});
