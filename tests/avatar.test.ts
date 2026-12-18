import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import sharp from "sharp";
import * as rules from "@/core/domain/identity/avatar";
import * as news from "@/core/domain/news/image";
import * as limits from "@/core/application/rate-limit/fixed-window";

function load(path: string, imports: Record<string, unknown> = {}) {
  const exports: Record<string, unknown> = {};
  runInNewContext(ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, { exports, Uint8Array, Buffer, Request, Response, TextDecoder, require: (key: string) => imports[key] ?? {} });
  return exports;
}
const http = load("src/shared/server/http.ts");
const processing = load("src/infrastructure/news/image-processing.ts", {
  sharp, "@/core/domain/news/image": news, "@/shared/server/http": http,
});
const avatar = load("src/infrastructure/auth/avatar.ts", {
  sharp, "@/core/domain/identity/avatar": rules, "@/infrastructure/news/image-processing": processing, "@/shared/server/http": http,
});
const read = avatar.readAvatar as (r: Request) => Promise<string | null>;
function request(body: BodyInit, type = "application/json") {
  return new Request("https://coinsecret.io/api/me/avatar", { method: "POST", headers: { "content-type": type }, body });
}

test("avatar choices resolve to three square assets or initials, never arbitrary URLs", async () => {
  assert.equal(rules.AVATARS.length, 3);
  for (const preset of rules.AVATARS) {
    const meta = await sharp("public" + preset).metadata();
    assert.equal(meta.width, 256);
    assert.equal(meta.height, 256);
    assert.equal(rules.profileImage(await read(request(JSON.stringify({ preset })))), preset);
  }
  assert.equal(await read(request('{"preset":null}')), null);
  await assert.rejects(read(request('{"preset":"https://example.org/test.png"}')));
  assert.equal(rules.profileImage("data:image/svg+xml;base64,YQ=="), null);
});

test("avatar upload crops, re-encodes and strips metadata, rejects malformed or oversized files", async () => {
  const png = await sharp({ create: { width: 400, height: 240, channels: 3, background: "blue" } }).withMetadata().png().toBuffer();
  const src = rules.profileImage(await read(request(new Uint8Array(png), "image/png")));
  assert.ok(src);
  const meta = await sharp(Buffer.from(src.split(",")[1], "base64")).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.exif], ["webp", 192, 192, undefined]);
  await assert.rejects(read(request("not a photo", "image/jpeg")));
  await assert.rejects(read(request(new Uint8Array(png), "image/webp")));
  await assert.rejects(read(request(new Uint8Array(8 * 1024 * 1024 + 1), "image/png")));
});

test("avatar mutation always targets the session user and only changes the image", async () => {
  let update;
  const route = load("src/app/api/me/avatar/route.ts", {
    "@/core/application/rate-limit/fixed-window": limits,
    "@/infrastructure/auth/current-user": { requireUser: async () => ({ id: "self" }) },
    "@/infrastructure/auth/avatar": avatar,
    "@/infrastructure/database/prisma": { prisma: { user: { update: (value: unknown) => { update = value; } } } },
    "@/shared/server/admin-request": { assertAdminOrigin: () => {} },
    "@/shared/server/http": http,
  });
  const post = route.POST as (r: Request) => Promise<Response>;
  const preset = rules.AVATARS[0];
  assert.equal((await post(request(JSON.stringify({ preset, id: "other", role: "ADMIN" })))).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(update)), { where: { id: "self" }, data: { image: preset }, select: { id: true } });
});
