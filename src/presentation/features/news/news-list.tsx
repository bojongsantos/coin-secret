/* eslint-disable @next/next/no-img-element -- Uploaded covers are optimized before storage, external HTTPS covers never hit the server. */
"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, Newspaper, Search, X } from "lucide-react";
import type { ArticlePreview, ArticleQuery } from "@/core/domain/news/article";
import { useT } from "@/presentation/hooks/use-translate";
import { newsPath } from "./news-metadata";

function Story({ story, lead = false }: { story: ArticlePreview; lead?: boolean }) {
  const { locale } = useT();
  const date = story.publishedAt && new Date(story.publishedAt).toLocaleDateString(locale === "id" ? "id-ID" : "en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta",
  });
  const grid = !story.coverUrl ? "" : lead
    ? "@min-[48rem]:grid-cols-[1.18fr_1fr]"
    : "@min-[36rem]:grid-cols-[0.75fr_1fr]";
  return (
    <article className="@container min-w-0">
      <Link
        href={`/news/${story.slug}`}
        className={`group grid h-full min-w-0 items-center gap-4 rounded-2xl border border-border bg-surface transition-colors hover:border-accent/60 ${grid} ${lead ? "p-3 sm:gap-7 sm:p-5" : "p-3 sm:p-4"}`}
      >
        {story.coverUrl && (
          <div className="aspect-video w-full overflow-hidden rounded-xl bg-surface-2">
            <img
              src={story.coverUrl} alt={story.coverAlt} width={1600} height={900}
              loading={lead ? "eager" : "lazy"} fetchPriority={lead ? "high" : "auto"}
              decoding="async" referrerPolicy="no-referrer"
              className="h-full w-full object-contain"
            />
          </div>
        )}
        <div className={`min-w-0 wrap-anywhere ${lead ? "p-1 sm:p-3" : "p-1"}`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold text-accent-2">{story.category}</span>
            {story.publishedAt && <time dateTime={story.publishedAt} className="text-muted">{date}</time>}
          </div>
          <h2 className={`mt-2 font-bold tracking-tight text-pretty transition-colors group-hover:text-accent-2 ${lead ? "text-2xl leading-tight @min-[58rem]:text-[clamp(1.75rem,2.55cqi,2.5rem)]" : "text-xl leading-snug"}`}>
            {story.title}
          </h2>
          {lead && <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted">{story.summary}</p>}
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted">
            <span>{story.authorName}</span>
            <ArrowUpRight aria-hidden className="size-5 shrink-0 text-accent-2 transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" />
          </div>
        </div>
      </Link>
    </article>
  );
}

function Stories({ rows }: { rows: ArticlePreview[] }) {
  return (
    <div className={`grid gap-4 ${rows.length > 1 ? "@min-[42rem]:grid-cols-2" : ""}`}>
      {rows.map((story) => <Story key={story.slug} story={story} />)}
    </div>
  );
}

export function MoreStories({ rows }: { rows: ArticlePreview[] }) {
  const { t } = useT();
  return (
    <section className="@container mx-auto max-w-6xl border-t border-border py-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold tracking-tight">{t("news.more")}</h2>
        <Link href="/news" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-2 hover:underline">
          {t("news.all")} <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
      <Stories rows={rows} />
    </section>
  );
}

interface NewsListProps {
  rows: ArticlePreview[];
  hasMore: boolean;
  query: ArticleQuery;
  categories: string[];
}

export function NewsList({ rows, hasMore, query, categories }: NewsListProps) {
  const { t } = useT();
  const filtered = Boolean(query.q || query.category);
  const showCategories = categories.length > 1 || Boolean(query.category);
  const featured = query.page === 1 && !filtered ? rows[0] : undefined;
  const remaining = featured ? rows.slice(1) : rows;
  const pageUrl = (page: number) => newsPath({ ...query, page });
  const linkClass = "inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-3 hover:border-accent";
  return (
    <section className="@container w-full animate-rise py-3 sm:py-5">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
        <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight sm:text-4xl">
          <Newspaper aria-hidden className="size-7 text-accent-2" />{t("news.title")}
        </h1>
        <form action="/news" role="search" aria-label={t("news.search")} key={newsPath(query)}
          className={`grid w-full min-w-0 items-center gap-2 @min-[36rem]:flex @min-[52rem]:w-auto ${filtered ? "grid-cols-[minmax(0,1fr)_auto_auto]" : "grid-cols-[minmax(0,1fr)_auto]"}`}>
          <label className={`flex min-h-11 min-w-0 flex-auto items-center gap-2 rounded-xl border border-border bg-surface px-3 focus-within:border-accent ${showCategories ? "col-span-full" : ""}`}>
            <Search aria-hidden className="size-4 shrink-0 text-muted" />
            <span className="sr-only">{t("news.search")}</span>
            <input type="search" name="q" defaultValue={query.q} maxLength={80} placeholder={t("news.search")}
              className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none sm:text-sm" />
          </label>
          {showCategories && (
            <select aria-label={t("news.category")} name="category" defaultValue={query.category}
              className="min-h-11 min-w-0 max-w-full flex-auto rounded-xl border border-border bg-surface px-3 text-base sm:max-w-48 sm:text-sm">
              <option value="">{t("news.categories")}</option>
              {categories.map((category) => <option key={category}>{category}</option>)}
            </select>
          )}
          <button type="submit" className="cs-primary min-h-11 rounded-xl px-4 text-sm font-semibold text-white">{t("search.short")}</button>
          {filtered && (
            <Link href="/news" className="inline-flex size-11 items-center justify-center rounded-xl border border-border hover:border-accent"
              aria-label={t("news.clear")} title={t("news.clear")}>
              <X aria-hidden className="size-5" />
            </Link>
          )}
        </form>
      </header>
      <div className="space-y-4">
        {!rows.length && (
          <div className="rounded-2xl border border-border bg-surface px-5 py-10 text-center">
            <h2 className="text-xl font-semibold">{t(filtered ? "news.noMatches" : "news.empty")}</h2>
            {filtered && <Link href="/news" className="mt-3 inline-block py-2 font-medium text-accent-2 hover:underline">{t("news.clear")}</Link>}
          </div>
        )}
        {featured && <Story story={featured} lead />}
        {remaining.length > 0 && <Stories rows={remaining} />}
      </div>
      {(query.page > 1 || hasMore) && (
        <nav aria-label={t("news.pages")} className="mt-6 flex flex-wrap items-center justify-between gap-2 text-sm">
          {query.page > 1 ? (
            <Link href={pageUrl(query.page - 1)} rel="prev" className={linkClass}>
              <ArrowLeft aria-hidden className="size-4" />{t("news.previous")}
            </Link>
          ) : <span />}
          <span className="text-muted">{t("news.page", { page: query.page })}</span>
          {hasMore ? (
            <Link href={pageUrl(query.page + 1)} rel="next" className={linkClass}>
              {t("news.next")}<ArrowRight aria-hidden className="size-4" />
            </Link>
          ) : <span />}
        </nav>
      )}
    </section>
  );
}
