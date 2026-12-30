import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LandingPage } from "@/presentation/features/landing/landing-page";
import { getCurrentUser } from "@/infrastructure/auth/current-user";
import { billingQuote } from "@/core/domain/billing/plans";
import { selectedPaymentProvider } from "@/infrastructure/billing/gateway-factory";

export const dynamic = "force-dynamic";

const title = "CoinSecret | Crypto Signals & Supply and Demand Charts";
const description = "Scan crypto markets for long and short setups. Explore supply and demand zones, trading plans with entry, targets and stop loss, and the latest crypto news.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "https://coinsecret.io/" },
  openGraph: { title, description, type: "website", url: "/", images: ["/og.png"] },
  twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
};

/**
 * The root, which is two different things depending on who is asking.
 *
 * A visitor who has never signed in gets the landing page; someone with a
 * session gets the board they came for, without a marketing page in the way.
 * Signed-in readers keep every bookmark they had, because "/" still ends at
 * the dashboard for them.
 */
export default async function HomePage() {
  const user = await getCurrentUser().catch(() => null);
  if (user) redirect("/dashboard");
  const paymentProvider = selectedPaymentProvider();
  const quotes = {
    monthly: billingQuote("monthly", paymentProvider),
    sixMonth: billingQuote("sixMonth", paymentProvider),
    annual: billingQuote("annual", paymentProvider),
  };
  return <LandingPage quotes={quotes} />;
}
