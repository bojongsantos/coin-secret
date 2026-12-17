import type { Metadata } from "next";
import { getCurrentUser } from "@/infrastructure/auth/current-user";
import { prisma } from "@/infrastructure/database/prisma";
import { providerCopy } from "@/core/domain/billing/provider-copy";
import { selectedPaymentProvider } from "@/infrastructure/billing/gateway-factory";
import { PricingModule } from "@/presentation/features/pricing/pricing-module";
import { AppShell } from "@/presentation/layout/app-shell";
import { billingQuote, isBillingPeriod } from "@/core/domain/billing/plans";

export const metadata: Metadata = {
  title: "CoinSecret",
  description: "Compare CoinSecret Free and Pro plans, access periods, and payment options.",
  alternates: { canonical: "https://coinsecret.io/pricing" },
};

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const { period } = await searchParams;
  const user = await getCurrentUser();
  const subscription = user
    ? await prisma.subscription.findUnique({
        where: { userId: user.id },
        select: { currentPeriodEnd: true },
      })
    : null;

  const paymentProvider = selectedPaymentProvider();
  const quotes = {
    monthly: billingQuote("monthly", paymentProvider),
    sixMonth: billingQuote("sixMonth", paymentProvider),
    annual: billingQuote("annual", paymentProvider),
  };

  return (
    <AppShell>
      <PricingModule
        initialPeriod={isBillingPeriod(period) ? period : "annual"}
        authenticated={user !== null}
        plan={user?.plan ?? null}
        periodEnd={subscription?.currentPeriodEnd?.toISOString() ?? null}
        provider={providerCopy(paymentProvider)}
        quotes={quotes}
      />
    </AppShell>
  );
}
