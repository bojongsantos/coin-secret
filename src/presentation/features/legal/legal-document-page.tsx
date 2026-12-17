"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_OPERATOR,
  LEGAL_SLUGS,
  bilingualText,
  legalDocument,
  type LegalSlug,
} from "@/core/domain/legal/documents";
import { BrandLockup } from "@/presentation/ui/brand-logo";
import { useT } from "@/presentation/hooks/use-translate";
import { useLocale } from "@/presentation/hooks/use-ui-preference";
import { oppositeLocale } from "@/core/domain/i18n/locale";

/**
 * One legal document, in the reader's language.
 *
 * Rendered on the public document background rather than inside AppShell: the
 * reader of a refund policy is often not signed in yet, and the app frame
 * assumes a session.
 */
export function LegalDocumentPage({ slug }: { slug: LegalSlug }) {
  const { t, locale } = useT();
  const { setLocale } = useLocale();
  const document = legalDocument(slug);
  const others = LEGAL_SLUGS.filter((other) => other !== slug);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <main className="mx-auto max-w-3xl px-5 py-14">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" aria-label={t("legal.backHome")} className="inline-block">
            <BrandLockup height={22} tone="dark" />
          </Link>
          <button
            type="button"
            onClick={() => setLocale(oppositeLocale(locale))}
            className="rounded-lg border border-border px-3 py-1.5 text-[12.5px] font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
            aria-label={t("language.switchTo")}
            lang={oppositeLocale(locale)}
          >
            {t("language.switchTo")}
          </button>
        </div>

        <h1 className="mt-8 text-[26px] font-bold tracking-tight">
          {bilingualText(document.title, locale)}
        </h1>
        <p className="mt-2 text-[14px] text-muted">{bilingualText(document.summary, locale)}</p>

        <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-2">
          <ShieldCheck className="size-4" aria-hidden="true" />
          <span>{t("legal.effective", { date: LEGAL_EFFECTIVE_DATE })}</span>
          <span aria-hidden="true">·</span>
          <span>
            {t("legal.operator", {
              operator: LEGAL_OPERATOR.name,
              jurisdiction: bilingualText(LEGAL_OPERATOR.jurisdiction, locale),
            })}
          </span>
        </p>

        <div className="mt-10 space-y-8">
          {document.sections.map((section) => (
            <section key={section.heading.en}>
              <h2 className="text-[15.5px] font-semibold">
                {bilingualText(section.heading, locale)}
              </h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph.en} className="mt-2.5 text-[13.5px] leading-relaxed text-muted">
                  {bilingualText(paragraph, locale)}
                </p>
              ))}
              {section.items && (
                <ul className="mt-3 list-disc space-y-1.5 pl-5">
                  {section.items.map((item) => (
                    <li key={item.en} className="text-[13.5px] leading-relaxed text-muted">
                      {bilingualText(item, locale)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        {slug === "support" && <a className="mt-6 inline-block text-accent-blue underline" href={"mailto:" + LEGAL_OPERATOR.supportEmail}>{LEGAL_OPERATOR.supportEmail}</a>}
        <nav className="mt-12 border-t border-border pt-6" aria-label={t("legal.otherDocuments")}>
          <h2 className="text-[12.5px] font-semibold text-muted-2">{t("legal.otherDocuments")}</h2>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {others.map((other) => (
              <li key={other}>
                <Link
                  href={`/${other}`}
                  className="text-[13.5px] text-accent-blue underline-offset-4 hover:underline"
                >
                  {bilingualText(legalDocument(other).title, locale)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </main>
    </div>
  );
}
