import type { Metadata } from "next";
import type { Article, ArticleQuery } from "@/core/domain/news/article";

const site = "https://coinsecret.io";
const journal = `${site}/news`;

export function newsPath({ page, category, q }: ArticleQuery) {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (category) params.set("category", category);
  if (q) params.set("q", q);
  return params.size ? `/news?${params}` : "/news";
}

export function feedMetadata(query: ArticleQuery): Metadata {
  const filtered = Boolean(query.q || query.category);
  // Archive pages have distinct articles. Search results never replace them.
  const url = filtered ? journal : site + newsPath(query);
  const page = query.page > 1 && !filtered ? ` · Page ${query.page}` : "";
  const title = `Crypto News & Market Research${page} | CoinSecret`;
  const description = "Follow Bitcoin, altcoins and blockchain with CoinSecret’s latest market news and research.";
  return {
    title, description,
    alternates: { canonical: url },
    robots: { index: !filtered, follow: true, "max-image-preview": "large" },
    openGraph: { title, description, url, type: "website", siteName: "CoinSecret", images: [`${site}/og.png`] },
    twitter: { card: "summary_large_image", title, description, images: [`${site}/og.png`] },
  };
}

export function articleMetadata(article: Article): Metadata {
  const title = article.seoTitle || `${article.title} | CoinSecret`;
  const description = article.seoDescription || article.summary;
  const url = `${journal}/${article.slug}`;
  const image = new URL(article.coverUrl || "/og.png", site).href;
  return {
    title, description,
    alternates: { canonical: url },
    authors: [{ name: article.authorName }],
    robots: { index: true, follow: true, "max-image-preview": "large" },
    openGraph: {
      type: "article", siteName: "CoinSecret", title, description, url, section: article.category,
      publishedTime: article.publishedAt ?? undefined, modifiedTime: article.updatedAt,
      authors: [article.authorName], images: [{ url: image, alt: article.coverAlt || "CoinSecret" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export function articleJsonLd(article: Article) {
  const url = `${journal}/${article.slug}`;
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": /^(news|berita)$/i.test(article.category) ? "NewsArticle" : "Article",
        mainEntityOfPage: url,
        url, headline: article.title, articleSection: article.category, description: article.summary,
        author: { "@type": "Person", name: article.authorName },
        datePublished: article.publishedAt, dateModified: article.updatedAt,
        publisher: { "@type": "Organization", name: "CoinSecret", url: site },
        ...(article.coverUrl ? { image: [new URL(article.coverUrl, site).href] } : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "CoinSecret", item: site },
          { "@type": "ListItem", position: 2, name: "News", item: journal },
          { "@type": "ListItem", position: 3, name: article.title, item: url },
        ],
      },
    ],
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
