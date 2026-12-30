import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { TERMINAL_SETUP_STATUSES } from "@/core/domain/analysis/setup-lifecycle";
import { TIMEFRAMES } from "@/core/domain/market/timeframe";
import { MARKET_EXCHANGES } from "@/core/domain/market/exchange";

test("only entitled users can page through finished or missed plans", async () => {
  class HttpError extends Error { constructor(public status: number) { super(); } }
  let access = false;
  const calls: Array<{ skip: number; take: number; where: { status: string; archivedAt: null } }> = [];
  const dependencies = {
    TERMINAL_SETUP_STATUSES, TIMEFRAMES, MARKET_EXCHANGES, HttpError,
    apiError: (error: HttpError) => new Response(null, { status: error.status }),
    requireUser: async () => ({ id: "reader" }),
    canUserAccessFeature: async (_user: unknown, feature: string) => access && feature === "signals",
    marketReadPrisma: { trackedSetup: { findMany: async (input: typeof calls[number]) => {
      calls.push(input);
      return Array.from({ length: 21 }, (_, i) => ({ signature: String(i) }));
    } } },
  };
  const exports: { GET?: (request: Request) => Promise<Response> } = {};
  runInNewContext(ts.transpileModule(readFileSync("src/app/api/signals/history/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, Response, URL, require: () => dependencies });
  const request = (query: string) => exports.GET!(new Request("https://coinsecret.invalid/api/signals/history?" + query));
  assert.equal((await request("")).status, 403);
  access = true;
  for (const page of [-1, 0, 1.5, 1e7]) assert.equal((await request("page=" + page)).status, 400);
  assert.equal(calls.length, 0);
  const response = await request("page=2&missed=1");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const data = await response.json();
  assert.ok(data.more);
  assert.equal(data.rows.length, 20);
  assert.equal(calls[0].where.archivedAt, null);
  assert.equal(calls[0].where.status, "Missed");
  assert.equal(calls[0].skip, 20);
  assert.equal(calls[0].take, 21);
  await request("");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1].where.status)), { in: TERMINAL_SETUP_STATUSES });
});
