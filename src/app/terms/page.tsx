import type { Metadata } from "next";
import { LegalDocumentPage } from "@/presentation/features/legal/legal-document-page";

export const metadata: Metadata = {
  title: "Terms of Service · CoinSecret",
  description: "Terms and conditions for using CoinSecret.",
};

export default function TermsPage() {
  return <LegalDocumentPage slug="terms" />;
}
