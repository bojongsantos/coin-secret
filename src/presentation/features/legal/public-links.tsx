import Link from "next/link";
import { LEGAL_SLUGS, legalDocument } from "@/core/domain/legal/documents";
import { useT } from "@/presentation/hooks/use-translate";

export function PublicLinks() {
  const { locale } = useT();
  return (
    <nav className="flex flex-wrap justify-center gap-x-6 gap-y-3 px-4 py-6 text-[13px] text-muted">
      <Link className="hover:underline" href="/pricing#comparison">Free vs Pro</Link>
      {LEGAL_SLUGS.map(slug => <Link className="hover:underline" key={slug} href={"/" + slug}>{legalDocument(slug).title[locale]}</Link>)}
    </nav>
  );
}
