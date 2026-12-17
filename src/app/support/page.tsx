import type { Metadata } from "next";
import { LegalDocumentPage } from "@/presentation/features/legal/legal-document-page";

export const metadata: Metadata = {
  title: "Support · CoinSecret",
  description: "How to contact CoinSecret support.",
};

export default function SupportPage() {
  return <LegalDocumentPage slug="support" />;
}
