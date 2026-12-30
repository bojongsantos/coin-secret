import type { MetadataRoute } from "next";
import { articleSitemap } from "@/infrastructure/news/articles";

export const dynamic = "force-dynamic";

/**
 * Only approved public pages are submitted. Application pages carry noindex;
 * approved policies and contact pages are public.
 */
const PUBLIC_ROUTES: Array<{ path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" | "yearly" }> = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/pricing", priority: 0.9, changeFrequency: "monthly" },
  ...["terms", "privacy", "refund", "support"].map(slug => ({ path: "/" + slug, priority: 0.5, changeFrequency: "yearly" as const })),
  { path: "/news", priority: 0.8, changeFrequency: "daily" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // A database outage must not take the whole sitemap down: the static public
  // routes stay valid, so article URLs degrade to an empty list instead.
  let articles: Awaited<ReturnType<typeof articleSitemap>> = [];
  try {
    articles = await articleSitemap();
  } catch {
    articles = [];
  }
  return [...PUBLIC_ROUTES.map((route) => ({
    url: `https://coinsecret.io${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  })), ...articles.map((article) => {
    // Only submit our own uploaded images. Third-party HTTPS covers can
    // contain signed query strings and are discoverable via the article.
    const upload = /^(?:https:\/\/coinsecret\.io)?(\/api\/news\/images\/[a-f0-9-]{36})$/i.exec(article.coverUrl);
    return {
      url: `https://coinsecret.io/news/${article.slug}`,
      lastModified: article.updatedAt,
      priority: 0.7,
      ...(upload ? { images: [`https://coinsecret.io${upload[1]}`] } : {}),
    };
  })];
}
