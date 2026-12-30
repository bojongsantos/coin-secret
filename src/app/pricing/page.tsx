import type { Metadata } from "next";
import { getCurrentUser } from "@/infrastructure/auth/current-user";
import { prisma } from "@/infrastructure/database/prisma";
import { selectedPaymentProvider } from "@/infrastructure/billing/gateway-factory";
import { PricingModule } from "@/presentation/features/pricing/pricing-module";
import { AppShell } from "@/presentation/layout/app-shell";
import { billingQuote, isBillingPeriod } from "@/core/domain/billing/plans";

const title = "CoinSecret Pricing | Compare Free and Pro Plans";
const description = "Compare Free and Pro access to crypto signals, charts and trading plans. Check monthly, six-month and annual prices in Indonesian rupiah.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "https://coinsecret.io/pricing" },
  openGraph: { title, description, type: "website", url: "/pricing", images: ["/og.png"] },
  twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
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
        quotes={quotes}
      />
    </AppShell>
  );
}
