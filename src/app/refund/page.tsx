import type { Metadata } from "next";
import { LegalDocumentPage } from "@/presentation/features/legal/legal-document-page";

export const metadata: Metadata = {
  title: "Refund Policy · CoinSecret",
  description: "Our policy on refunds and payment disputes.",
};

export default function RefundPage() {
  return <LegalDocumentPage slug="refund" />;
}
