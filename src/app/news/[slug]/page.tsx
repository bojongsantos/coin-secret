import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { moreArticles, publishedArticle } from "@/infrastructure/news/articles";
import { ArticleView } from "@/presentation/features/news/article-view";
import { MoreStories } from "@/presentation/features/news/news-list";
import { articleJsonLd, articleMetadata } from "@/presentation/features/news/news-metadata";
import { AppShell } from "@/presentation/layout/app-shell";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await publishedArticle((await params).slug);
  if (!article) return { title: "Article not found | CoinSecret", robots: { index: false } };
  return articleMetadata(article);
}

async function OtherArticles({ slug }: { slug: string }) {
  // An optional recommendation must never block or break the article itself.
  const stories = await moreArticles(slug).catch(() => []);
  return stories.length ? <MoreStories rows={stories} /> : null;
}

export default async function ArticlePage({ params }: Props) {
  const article = await publishedArticle((await params).slug);
  if (!article) notFound();
  return (
    <AppShell>
      <ArticleView article={article} slug={article.slug} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: articleJsonLd(article) }} />
      <Suspense fallback={null}>
        <OtherArticles slug={article.slug} />
      </Suspense>
    </AppShell>
  );
}
