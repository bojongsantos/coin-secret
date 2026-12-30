import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { articleQuery } from "@/core/domain/news/article";
import { articleList, newsCategories } from "@/infrastructure/news/articles";
import { NewsList } from "@/presentation/features/news/news-list";
import { feedMetadata } from "@/presentation/features/news/news-metadata";
import { AppShell } from "@/presentation/layout/app-shell";

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const parsed = articleQuery.safeParse(await searchParams);
  return parsed.success ? feedMetadata(parsed.data) : { robots: { index: false, follow: true } };
}
export default async function NewsPage({ searchParams }: Props) {
  const parsed = articleQuery.safeParse(await searchParams);
  const query = parsed.success ? parsed.data : articleQuery.parse({});
  const [list, categories] = await Promise.all([articleList(query), newsCategories()]);
  if (query.page > 1 && !query.q && !query.category && !list.rows.length) notFound();
  return <AppShell><NewsList {...list} query={query} categories={categories} /></AppShell>;
}
