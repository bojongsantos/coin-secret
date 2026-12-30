import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        // Published covers and inline images have their own public response.
        // Draft image access is still enforced by the route itself.
        allow: ["/", "/api/news/images/"],
        disallow: ["/api/"],
      },
    ],
    sitemap: "https://coinsecret.io/sitemap.xml",
  };
}
