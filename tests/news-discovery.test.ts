import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Article } from "@/core/domain/news/article";
import { NewsList } from "@/presentation/features/news/news-list";
import { ArticleView } from "@/presentation/features/news/article-view";
import { articleJsonLd, articleMetadata, feedMetadata, newsPath } from "@/presentation/features/news/news-metadata";

Object.assign(globalThis, { React });
const story: Article = {
  id: "one", version: 1, title: "A market update", slug: "a-market-update", category: "News",
  authorName: "Editorial", coverUrl: "/api/news/images/123e4567-e89b-42d3-a456-426614174000", coverAlt: "Cover",
  body: "Intro\n## One\n*Emphasis*\n## Two\n**Details**", summary: "Read the latest story",
  seoTitle: "Market update", seoDescription: "Story description", status: "PUBLISHED",
  publishedAt: "2026-11-07T09:00:00Z", updatedAt: "2026-11-08T09:00:00Z", createdAt: "2026-11-06T09:00:00Z",
};

test("article metadata keeps the editor's titles, permits large previews and protects JSON-LD", () => {
  const meta = articleMetadata(story);
  assert.equal(meta.title, story.seoTitle);
  assert.equal(meta.description, story.seoDescription);
  assert.equal(meta.alternates?.canonical, "https://coinsecret.io/news/a-market-update");
  assert.equal(meta.openGraph?.url, meta.alternates?.canonical);
  assert.deepEqual(meta.robots, { index: true, follow: true, "max-image-preview": "large" });
  const title = "</script><script>bad()</script>";
  const json = articleJsonLd({ ...story, title });
  assert.ok(!json.includes("<"));
  const [article, crumbs] = JSON.parse(json)["@graph"];
  assert.equal(article.headline, title);
  assert.equal(article["@type"], "NewsArticle");
  assert.equal(article.datePublished, story.publishedAt);
  assert.equal(article.dateModified, story.updatedAt);
  assert.equal(article.mainEntityOfPage, meta.alternates?.canonical);
  assert.deepEqual(article.image, ["https://coinsecret.io" + story.coverUrl]);
  assert.equal(crumbs["@type"], "BreadcrumbList");
  assert.equal(crumbs.itemListElement.at(-1).item, article.url);
  const research = JSON.parse(articleJsonLd({ ...story, category: "Research", coverUrl: "" }))["@graph"][0];
  assert.equal(research["@type"], "Article");
  assert.equal(research.image, undefined);
});

test("unfiltered pages are self-canonical, while filtered searches stay out of the index", () => {
  const query = { page: 2, q: "", category: "" };
  assert.equal(newsPath({ ...query, page: 1 }), "/news");
  assert.equal(newsPath(query), "/news?page=2");
  assert.equal(feedMetadata(query).alternates?.canonical, "https://coinsecret.io/news?page=2");
  assert.equal((feedMetadata(query).robots as { index: boolean }).index, true);
  for (const filter of [{ category: "News" }, { q: "bitcoin" }]) {
    assert.equal((feedMetadata({ ...query, ...filter }).robots as { index: boolean }).index, false);
  }
  assert.equal(newsPath({ ...query, category: "Research", q: "A&B" }), "/news?page=2&category=Research&q=A%26B");
});

test("news cards and chronological pagination are crawlable without client interaction", () => {
  const html = renderToStaticMarkup(React.createElement(NewsList, {
    rows: [story, { ...story, slug: "more" }], hasMore: true, categories: ["News"],
    query: { page: 1, q: "", category: "" },
  }));
  assert.match(html, /href="\/news\/a-market-update"/);
  assert.match(html, /href="\/news\/more"/);
  assert.match(html, /href="\/news\?page=2"/);
  assert.match(html, /loading="eager"/);
  assert.match(html, /loading="lazy"/);
  assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.equal((html.match(/<article[\s>]/g) ?? []).length, 2);
});

test("reading outline links point to rendered sections and draft previews have no public share action", () => {
  const html = renderToStaticMarkup(React.createElement(ArticleView, { article: story, slug: story.slug }));
  assert.match(html, /<em>Emphasis<\/em>/);
  assert.match(html, /<strong[^>]*>Details<\/strong>/);
  assert.match(html, /Copy link/);
  const ids = Array.from(html.matchAll(/href="#(section-\d+)"/g), match => match[1]);
  assert.equal(ids.length, 2);
  for (const id of ids) assert.ok(html.includes('id="' + id + '"'));
  const draft = renderToStaticMarkup(React.createElement(ArticleView, { article: story }));
  assert.doesNotMatch(draft, /Copy link/);
});
