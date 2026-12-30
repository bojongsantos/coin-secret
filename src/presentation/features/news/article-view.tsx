/* eslint-disable @next/next/no-img-element -- Editorial HTTPS images are loaded directly without server-side fetching. */
import type { Article } from "@/core/domain/news/article";
import { articleBlocks } from "@/core/domain/news/content";
import { ArticleContent, sectionId } from "./article-content";
import { ArticleActions, ArticleByline, ArticleOutline } from "./reading-tools";

interface ArticleViewProps {
  article: Pick<Article, "title" | "summary" | "body" | "category" | "coverUrl" | "coverAlt" | "authorName" | "publishedAt">;
  // The admin preview has no public share URL.
  slug?: string;
}

export function ArticleView({ article, slug }: ArticleViewProps) {
  const blocks = articleBlocks(article.body);
  const sections = blocks.flatMap((block, index) => block.kind === "heading" && block.level === 2
    ? [{ id: sectionId(index), text: block.text.replace(/\[([^\]]+)\]\(https:\/\/[^)]+\)/g, "$1").replace(/\*+/g, "") }]
    : []);
  const minutes = Math.max(1, Math.ceil(article.body.trim().split(/\s+/).length / 220));

  return (
    <article className="mx-auto w-full max-w-5xl animate-fade pt-2 pb-9 wrap-anywhere sm:pb-12">
      <header className="mx-auto max-w-4xl">
        {slug && <ArticleActions slug={slug} />}
        <p className="flex items-center gap-2 text-sm font-bold text-accent-2">
          <span aria-hidden className="h-0.5 w-7 rounded-full bg-accent" />{article.category}
        </p>
        <h1 className="mt-3 text-[clamp(1.75rem,3.6vw,3rem)] leading-[1.14] font-bold tracking-tight text-pretty">
          {article.title || "Untitled article"}
        </h1>
        {article.summary && <p className="mt-4 text-lg leading-relaxed text-muted sm:text-xl">{article.summary}</p>}
        <ArticleByline author={article.authorName} publishedAt={article.publishedAt} minutes={minutes} />
      </header>
      {article.coverUrl && (
        <figure className="mt-6 sm:mt-8">
          <img src={article.coverUrl} alt={article.coverAlt} width={1600} height={900}
            decoding="async" fetchPriority="high" referrerPolicy="no-referrer"
            className="mx-auto block h-auto max-h-[80svh] w-full rounded-2xl border border-border bg-surface object-contain" />
        </figure>
      )}
      <div className="mx-auto mt-7 max-w-[44rem] sm:mt-10">
        {sections.length > 1 && <ArticleOutline sections={sections} />}
        <ArticleContent blocks={blocks} />
      </div>
    </article>
  );
}
