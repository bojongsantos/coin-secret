import test from "node:test";
import assert from "node:assert/strict";

import type { NextConfig } from "next";
import { createRequire } from "node:module";

// The hosting build wraps next.config.ts as CommonJS. Test both module shapes.
const configModule = createRequire(import.meta.url)("../next.config.ts");
const nextConfig: NextConfig = configModule.default ?? configModule;

test("www permanently redirects to the canonical host", async () => {
  const redirects = await nextConfig.redirects?.();
  assert.ok(redirects?.some((redirect) =>
    redirect.source === "/:path*"
    && redirect.destination === "https://coinsecret.io/:path*"
    && redirect.permanent
    && redirect.has?.some((condition) => condition.type === "host" && condition.value === "www.coinsecret.io"),
  ));
});

test("application and auth pages send noindex while approved pages remain indexable", async () => {
  const rules = await nextConfig.headers?.();
  assert.ok(rules);
  const noindexPaths = ["/dashboard", "/signals", "/scanner", "/analysis", "/patterns", "/account", "/admin", "/login", "/register", "/forgot-password", "/reset-password", "/verify-email"];
  for (const path of noindexPaths) {
    const match = rules.find((rule) => rule.source === path || (path === "/admin" && rule.source === "/admin/:path*"));
    assert.ok(match?.headers.some((header) => header.key === "X-Robots-Tag" && header.value === "noindex"), path);
  }
  for (const path of ["/", "/pricing", "/terms", "/privacy", "/refund", "/support"]) {
    assert.ok(!rules.some((rule) => rule.source === path && rule.headers.some((header) => header.key === "X-Robots-Tag")), path);
  }
});
