"use client";

import Link from "next/link";
import { ArrowLeft, Check, ChevronDown, Clock3, Link2 } from "lucide-react";
import { useState } from "react";
import { useT } from "@/presentation/hooks/use-translate";

export function ArticleActions({ slug }: { slug: string }) {
  const { t } = useT();
  const [result, setResult] = useState<"idle" | "copied" | "manual">("idle");
  const url = `https://coinsecret.io/news/${slug}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setResult("copied");
    } catch {
      setResult("manual");
    }
  }
  return (
    <nav aria-label={t("nav.news")} className="mb-5 flex flex-wrap items-center justify-between gap-2">
      <Link href="/news" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted transition-colors hover:text-foreground">
        <ArrowLeft aria-hidden className="size-4" />{t("news.all")}
      </Link>
      <button type="button" onClick={copy} onBlur={() => { if (result === "copied") setResult("idle"); }}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm transition-colors hover:border-accent">
        {result === "copied" ? <Check aria-hidden className="size-4 text-positive" /> : <Link2 aria-hidden className="size-4" />}
        <span aria-live="polite">{t(result === "copied" ? "news.copied" : "news.copy")}</span>
      </button>
      {result === "manual" && (
        <input aria-label={t("news.copy")} readOnly value={url} onFocus={(event) => event.currentTarget.select()}
          className="min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-base" />
      )}
    </nav>
  );
}

export function ArticleByline({ author, publishedAt, minutes }: {
  author: string; publishedAt: string | null; minutes: number;
}) {
  const { locale, t } = useT();
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
      <span className="font-semibold text-foreground">{author}</span>
      {publishedAt && (
        <time dateTime={publishedAt}>
          {new Date(publishedAt).toLocaleDateString(locale === "id" ? "id-ID" : "en-GB", {
            day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta",
          })}
        </time>
      )}
      <span className="inline-flex items-center gap-1.5">
        <Clock3 aria-hidden className="size-4" />{t("news.readTime", { minutes })}
      </span>
    </div>
  );
}

export function ArticleOutline({ sections }: { sections: { id: string; text: string }[] }) {
  const { t } = useT();
  return (
    <details className="group mb-8 rounded-2xl border border-border bg-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold">
        {t("news.contents")}
        <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
      </summary>
      <ol className="list-decimal border-t border-border py-2 pr-4 pl-10 text-base marker:text-muted">
        {sections.map(({ id, text }) => (
          <li key={id}><a href={`#${id}`} className="block py-2 text-accent-2 hover:underline">{text}</a></li>
        ))}
      </ol>
    </details>
  );
}
