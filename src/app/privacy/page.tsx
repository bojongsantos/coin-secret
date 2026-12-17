import type { Metadata } from "next";
import { LegalDocumentPage } from "@/presentation/features/legal/legal-document-page";

export const metadata: Metadata = {
  title: "Privacy Policy · CoinSecret",
  description: "How CoinSecret handles your personal data.",
};

export default function PrivacyPage() {
  return <LegalDocumentPage slug="privacy" />;
}
