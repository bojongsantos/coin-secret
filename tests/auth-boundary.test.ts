import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash, randomBytes } from "node:crypto";
import ts from "typescript";
import * as zod from "zod";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { emailOTP } from "better-auth/plugins";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import * as profile from "@/core/domain/identity/profile";
import { createFixedWindowLimiter } from "@/core/application/rate-limit/fixed-window";
import * as subscriptionRules from "@/core/domain/access/subscription";

function load(path: string, dependencies: Record<string, unknown>, extra = {}) {
  const exports: Record<string, unknown> = {};
  runInNewContext(ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, Response, Request, Headers, URL, TextDecoder, Uint8Array, console,
    process: { env: { NODE_ENV: "production", BETTER_AUTH_URL: "http://localhost:3000" } },
    require(name: string) { if (name in dependencies) return dependencies[name]; throw new Error(`Unexpected import ${name}`); }, ...extra,
  });
  return exports;
}
const http = load("src/shared/server/http.ts", { "server-only": {}, zod });
function boundary(options: { status?: number; throws?: boolean; sessionThrows?: boolean } = {}) {
  const seen: unknown[] = [];
  const requests: Request[] = [];
  const delegated: string[] = [];
  const response = (method: string) => {
    delegated.push(method);
    if (options.throws) throw new Error("private database connection failure");
    return new Response(null, { status: options.status ?? 204 });
  };
  const route = load("src/app/api/auth/[...all]/route.ts", {
    "better-auth/next-js": { toNextJsHandler: () => ({ GET: () => response("GET"), POST: async (request: Request) => { requests.push(request); seen.push(await request.json()); return response("POST"); } }) },
    "node:crypto": { createHash },
    "@/core/application/rate-limit/fixed-window": { createFixedWindowLimiter },
    "@/infrastructure/auth/auth": { auth: {} },
    "@/infrastructure/auth/active-session": { getActiveSession: async () => { if (options.sessionThrows) throw new Error("private session failure"); return null; } },
    "@/shared/server/http": http,
  });
  return { post: route.POST as (request: Request) => Promise<Response>, get: route.GET as (request: Request) => Promise<Response>, seen, requests, delegated };
}
const request = (path: string, body: string, headers: HeadersInit = {}) => new Request(`http://localhost:3000/api/auth/${path}`, { method: "POST", body, headers: { "content-type": "application/json", ...headers } });

test("guest session polls need no database-backed auth handler", async () => {
  const f = boundary({ throws: true });
  for (const cookie of ["", "analytics=coinsecret; unrelated=session_token"]) {
    const result = await f.get(new Request("http://localhost:3000/api/auth/get-session", { headers: { cookie } }));
    assert.equal(result.status, 200);
    assert.equal(await result.json(), null);
    assert.equal(result.headers.get("cache-control"), "no-store");
  }
  assert.equal(f.delegated.length, 0);
});

test("auth infrastructure failures return a safe retryable response without changing credential errors", async () => {
  for (const options of [{ status: 500 }, { throws: true }, { sessionThrows: true }]) {
    const f = boundary(options);
    const headers = { cookie: "__Secure-coinsecret.session_token=fixture" };
    const get = await f.get(new Request("http://localhost:3000/api/auth/get-session", { headers }));
    const post = await f.post(request("sign-in/email", JSON.stringify({ email: "test@example.invalid", password: "unchanged password" }), headers));
    for (const response of [get, post]) {
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("retry-after"), "30");
      const body = await response.json();
      assert.equal(body.code, "AUTH_SERVICE_UNAVAILABLE");
      assert.doesNotMatch(JSON.stringify(body), /private|database|connection|session failure/);
    }
  }
  for (const status of [401, 403, 429]) {
    const f = boundary({ status });
    assert.equal((await f.post(request("sign-in/email", "{}"))).status, status);
  }
});

test("auth accepts framework-wrapped requests and preserves security context after its bounded read", async () => {
  const f = boundary();
  const controller = new AbortController();
  const body = { email: "wrapper@example.invalid", password: "unchanged pasted password" };
  const original = new Request("http://localhost:3000/api/auth/sign-in/email?callback=account", {
    method: "POST", body: JSON.stringify(body), signal: controller.signal,
    headers: { "content-type": "application/json", "content-length": "1", cookie: "session=fixture", origin: "https://coinsecret.example.invalid", "x-forwarded-for": "192.0.2.1" },
    credentials: "include", cache: "no-store", redirect: "manual", mode: "same-origin",
    referrer: "http://localhost:3000/login", referrerPolicy: "same-origin", integrity: "", keepalive: true,
  });
  // A wrapper exposes valid Web Request getters but does not own native
  // private fields, matching the Next.js development request failure.
  const wrapped = new Proxy(original, { get(target, property) {
    const value = Reflect.get(target, property, target);
    return typeof value === "function" ? value.bind(target) : value;
  } });
  assert.equal((await f.post(wrapped)).status, 204);
  assert.deepEqual(f.seen[0], body);
  const delegated = f.requests[0];
  for (const property of ["url", "method", "credentials", "cache", "redirect", "mode", "referrer", "referrerPolicy", "integrity", "keepalive"] as const) {
    assert.equal(delegated[property], original[property]);
  }
  for (const header of ["cookie", "origin", "x-forwarded-for", "content-type"]) {
    assert.equal(delegated.headers.get(header), original.headers.get(header));
  }
  assert.equal(delegated.headers.get("content-length"), null);
  assert.equal(delegated.signal.aborted, false);
  controller.abort();
  assert.equal(delegated.signal.aborted, true);
});

test("auth bounds chunked or dishonest-length JSON before delegation", async () => {
  const f = boundary();
  for (const headers of [{}, { "content-length": "1" }] as HeadersInit[]) {
    assert.equal((await f.post(request("sign-in/email", JSON.stringify({ email: "test@example.invalid", password: "x".repeat(65536) }), headers))).status, 413);
  }
  assert.equal(f.seen.length, 0);
  assert.equal((await f.post(request("sign-in/email", "not JSON"))).status, 400);
  assert.equal((await f.post(request("sign-in/email", "{}", { "content-type": "text/plain" }))).status, 415);
});
test("auth preserves valid delegated JSON and limits sign-in by normalized email", async () => {
  const f = boundary();
  const body = { email: "Account@Example.invalid", password: "same paste value", callbackURL: "/dashboard" };
  assert.equal((await f.post(request("sign-in/email", JSON.stringify(body)))).status, 204);
  assert.equal(JSON.stringify(f.seen[0]), JSON.stringify(body));
  for (let i = 0; i < 7; i++) assert.equal((await f.post(request("sign-in/email", JSON.stringify({ ...body, email: "account@example.invalid" })))).status, 204);
  assert.equal((await f.post(request("sign-in/email", JSON.stringify(body)))).status, 429);
});
test("production refuses demo authentication and reset while regular accounts remain usable", async () => {
  const f = boundary();
  for (const path of ["sign-in/email", "request-password-reset", "sign-up/email", "email-otp/verify-email"]) {
    assert.equal((await f.post(request(path, JSON.stringify({ email: "premium@coinsecret.local" })))).status, 400);
  }
  assert.equal(f.seen.length, 0);
  assert.equal((await f.post(request("request-password-reset", JSON.stringify({ email: "real@example.invalid" })))).status, 204);
});

function configuredAuth(sent: { email: string; html: string }[], throttle: (email: string, action: string) => Promise<number> = async () => 0, initializeRegistrationTrial: (id: string) => Promise<void> = async () => undefined, registrationEmailIssue: (email: string) => Promise<string | null> = async () => null) {
  return load("src/infrastructure/auth/auth.ts", {
    "server-only": {}, "better-auth": { betterAuth: (options: unknown) => options },
    "better-auth/api": { APIError, createAuthMiddleware, getSessionFromCtx }, zod,
    "@/core/domain/identity/profile": profile,
    "better-auth/adapters/prisma": { prismaAdapter: (_client: unknown, options: { provider: string }) => {
      assert.equal(options.provider, "mysql", "authentication must use the target database dialect");
      return undefined;
    } }, "better-auth/plugins": { emailOTP },
    "@/infrastructure/database/prisma": { prisma: {} },
    "@/infrastructure/email/email-service": { sendTransactionalEmail: async (mail: { email: string; html: string }) => sent.push(mail) },
    "@/infrastructure/auth/local-addresses": { localIPv4Addresses: () => [] },
    "@/shared/lib/trusted-origins": { resolveTrustedOrigins: () => ["http://localhost:3000"] },
    "@/infrastructure/auth/password-reset-throttle": { passwordResetThrottle: throttle },
    "@/infrastructure/auth/registration-trial": { initializeRegistrationTrial },
    "@/infrastructure/auth/registration-email": { registrationEmailIssue },
    "@/infrastructure/auth/google-config": { googleProvider: { clientId: "fixture", clientSecret: "fixture", disableImplicitSignUp: true } },
    "@/core/domain/identity/session-policy": { sessionLimits: () => ({ absoluteMs: 30 * 86_400_000 }) },
  }).auth as Parameters<typeof betterAuth>[0];
}

test("profile edits require a session and password changes verify the credential and rotate all sessions", async () => {
  const sent: { email: string; html: string }[] = [];
  const email = "profile@example.invalid";
  let cooldown = 0;
  const configured = configuredAuth(sent, async (recipient, action) => {
    assert.equal(recipient, email);
    assert.equal(action, "change");
    return cooldown;
  });
  const instance = betterAuth({
    ...configured, database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    secret: randomBytes(32).toString("base64"), rateLimit: { enabled: false }, logger: { disabled: true },
  });
  const password = randomBytes(24).toString("base64");
  const next = randomBytes(24).toString("base64");
  const send = (path: string, body: object, cookie = "", origin = "http://localhost:3000") =>
    instance.handler(request(path, JSON.stringify(body), { origin, cookie }));
  const cookies = (response: Response) => response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  const session = async (cookie: string) =>
    (await instance.handler(new Request("http://localhost:3000/api/auth/get-session", { headers: { cookie } }))).json();
  const login = () => send("sign-in/email", { email, password });
  const change = { currentPassword: password, newPassword: next, revokeOtherSessions: false };
  assert.equal((await send("change-password", change)).status, 401);
  assert.equal((await send("update-user", { name: "Alpha" })).status, 401);
  assert.equal((await send("sign-up/email", { email, password, name: "Test" })).status, 200);
  const otp = sent.at(-1)!.html.match(/<strong>(\d{6})<\/strong>/)![1];
  assert.equal((await send("email-otp/verify-email", { email, otp })).status, 200);
  const first = cookies(await login());
  const second = cookies(await login());
  for (const edit of [{ name: "   " }, { name: "Alpha", role: "ADMIN" }, { name: "Alpha", image: "invalid" }]) {
    assert.equal((await send("update-user", edit, first)).status, 400);
  }
  assert.equal((await send("update-user", { name: "  Rafi   Nur  " }, first)).status, 200);
  assert.equal((await session(first)).user.name, "Rafi Nur");
  assert.equal((await session(first)).user.email, email);
  assert.equal((await send("change-password", change, first, "https://foreign.example.invalid")).status, 403);
  assert.equal((await send("change-password", { ...change, newPassword: password }, first)).status, 400);
  assert.equal((await send("change-password", { ...change, newPassword: "short" }, first)).status, 400);
  assert.equal((await send("change-password", { ...change, currentPassword: "a different password" }, first)).status, 400);
  cooldown = 45;
  const limited = await send("change-password", change, first);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "45");
  assert.ok(await session(second));
  cooldown = 0;
  const changed = await send("change-password", change, first);
  assert.equal(changed.status, 200);
  assert.equal(await session(first), null);
  assert.equal(await session(second), null);
  assert.ok(await session(cookies(changed)));
  assert.equal((await login()).status, 401);
  assert.equal((await send("sign-in/email", { email, password: next })).status, 200);
});

test("profile rules preserve Unicode names and reject normalized password reuse", () => {
  assert.equal(profile.profileName("  Éva   陈  "), "Éva 陈");
  for (const invalid of [null, "a", "x".repeat(81), "bad\nname", "fake\u202euser", "<name>"]) {
    assert.equal(profile.profileName(invalid), null);
  }
  assert.equal(profile.passwordChangeIssue("Same password", "Ｓame password"), "PASSWORD_REUSED");
  assert.equal(profile.passwordChangeIssue("Current password", " ".repeat(15)), "INVALID_NEW_PASSWORD");
  assert.equal(profile.passwordChangeIssue("Current password", "Current password "), null);
});

test("Google-only users set their first password through a verified recovery code and keep Google linked", async () => {
  const sent: { email: string; html: string }[] = [];
  const email = "google-profile@example.invalid";
  const user = { id: "user-google", email, emailVerified: true, name: "Example", createdAt: new Date(), updatedAt: new Date() };
  const google = { id: "example", providerId: "google", accountId: "example", userId: user.id, createdAt: new Date(), updatedAt: new Date() };
  const instance = betterAuth({
    ...configuredAuth(sent), database: memoryAdapter({ user: [user], session: [], account: [google], verification: [] }),
    secret: randomBytes(32).toString("base64"), rateLimit: { enabled: false }, logger: { disabled: true },
  });
  const { internalAdapter } = await instance.$context;
  const send = (path: string, body: object) => instance.handler(request(path, JSON.stringify(body), { origin: "http://localhost:3000" }));
  const password = randomBytes(24).toString("base64");
  assert.equal((await send("email-otp/request-password-reset", { email })).status, 200);
  assert.equal(await internalAdapter.findCredentialAccount(user.id), null);
  const otp = sent.at(-1)!.html.match(/<strong>(\d{6})<\/strong>/)![1];
  const result = await send("email-otp/reset-password", { email, otp, password });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("set-cookie"), null);
  assert.equal((await send("sign-in/email", { email, password })).status, 200);
  const accounts = await internalAdapter.findAccounts(user.id);
  assert.deepEqual(accounts.map(account => account.providerId).sort(), ["credential", "google"]);
});

test("Google requires explicit same-email linking and verified provisioning", async () => {
  const configured = configuredAuth([], async () => 0, async () => {});
  assert.equal(configured?.account?.accountLinking?.disableImplicitLinking, true);
  assert.equal(configured?.account?.accountLinking?.allowDifferentEmails, false);
  assert.equal(configured?.account?.encryptOAuthTokens, true);
  assert.equal(configured?.session?.expiresIn, 30 * 86_400);
  const validate = configured?.user?.validateUserInfo;
  assert.ok(validate);
  const source = { action: "create-user", method: "oauth", oauth: { providerId: "google" } } as const;
  const context = {} as Parameters<typeof validate>[1];
  const result = await validate({ user: { email: "user@example.invalid", emailVerified: false }, source }, context);
  assert.equal(result?.error, "GOOGLE_EMAIL_NOT_VERIFIED");
});

test("actual auth configuration uses one 6-digit reset email, revokes sessions and retains verify-then-login", async () => {
  const sent: { email: string; html: string }[] = [];
  const trialUsers: string[] = [];
  const configured = configuredAuth(sent, async () => 0, async (id) => { trialUsers.push(id); });
  const instance = betterAuth({ ...configured, database: memoryAdapter({ user: [], session: [], account: [], verification: [] }), secret: randomBytes(32).toString("base64"), rateLimit: { enabled: false } });
  const email = "verify-flow@example.invalid";
  const password = randomBytes(24).toString("base64");
  const send = (path: string, body: object) => instance.handler(request(path, JSON.stringify(body), { origin: "http://localhost:3000" }));
  const signup = await send("sign-up/email", { email, password, name: "Test" });
  assert.equal(signup.status, 200);
  assert.equal(signup.headers.get("set-cookie"), null);
  assert.equal(trialUsers.length, 1, "new registrations initialize the trial before returning");
  assert.equal((await send("sign-up/email", { email, password, name: "Retry" })).status, 200);
  assert.equal(trialUsers.length, 2, "unverified registration retries repair the same original account");
  assert.equal(trialUsers[0], trialUsers[1]);
  assert.equal((await send("sign-in/email", { email, password })).status, 403);
  const otp = sent.at(-1)?.html.match(/<strong>(\d{6})<\/strong>/)?.[1];
  assert.ok(otp);
  for (const path of configured?.disabledPaths ?? []) {
    assert.equal((await send(path.replace(/^\//, ""), { email, otp, type: "email-verification" })).status, 404);
  }
  const verified = await send("email-otp/verify-email", { email, otp });
  assert.equal(verified.status, 200);
  assert.equal(verified.headers.get("set-cookie"), null);
  assert.equal(trialUsers.length, 3, "verification can also repair an interrupted trial grant");
  assert.equal(trialUsers[0], trialUsers[2]);
  const login = await send("sign-in/email", { email, password });
  assert.equal(login.status, 200);
  assert.ok(login.headers.get("set-cookie"));
  const before = sent.length;
  assert.equal((await send("email-otp/request-password-reset", { email })).status, 200);
  assert.equal(sent.length, before + 1, "Recovery sends one reset message, not a verification email as well");
  const resetOtp = sent.at(-1)?.html.match(/<strong>(\d{6})<\/strong>/)?.[1];
  assert.ok(resetOtp);
  assert.doesNotMatch(sent.at(-1)!.html, /href=|reset-password\?/);
  const context = await instance.$context;
  const stored = await context.internalAdapter.findVerificationValue(`forget-password-otp-${email}`);
  assert.ok(stored);
  assert.notEqual(stored.value.split(":")[0], resetOtp, "The database does not store a plain OTP");
  const nextPassword = randomBytes(24).toString("base64");
  const cookie = login.headers.get("set-cookie")!.split(",").map((part) => part.split(";")[0]).join(";");
  assert.ok(await (await instance.handler(new Request("http://localhost:3000/api/auth/get-session", { headers: { cookie } }))).json());
  assert.equal((await send("email-otp/reset-password", { email, otp, password: nextPassword })).status, 400, "Registration codes cannot reset a password");
  const resets = await Promise.all([0, 1].map(() => send("email-otp/reset-password", { email, otp: resetOtp, password: nextPassword })));
  assert.deepEqual(resets.map((response) => response.status).sort(), [200, 400], "A reset OTP is single-use under concurrent submissions");
  assert.equal(resets.find((response) => response.status === 200)?.headers.get("set-cookie"), null, "Reset never signs the user in");
  assert.equal(await (await instance.handler(new Request("http://localhost:3000/api/auth/get-session", { headers: { cookie } }))).json(), null, "Reset invalidates the previous session");
  assert.equal((await send("sign-in/email", { email, password })).status, 401);
  assert.equal((await send("sign-in/email", { email, password: nextPassword })).status, 200);
  assert.equal((await send("email-otp/request-password-reset", { email: "missing@example.invalid" })).status, 200);
  assert.equal(sent.length, before + 1, "Missing accounts get the same response but no email");
  await send("email-otp/request-password-reset", { email });
  const expiringOtp = sent.at(-1)!.html.match(/<strong>(\d{6})<\/strong>/)![1];
  await context.internalAdapter.updateVerificationByIdentifier(`forget-password-otp-${email}`, { expiresAt: new Date(Date.now() - 1_000) });
  assert.equal((await send("email-otp/reset-password", { email, otp: expiringOtp, password: nextPassword })).status, 400);
  await send("email-otp/request-password-reset", { email });
  const lockedOtp = sent.at(-1)!.html.match(/<strong>(\d{6})<\/strong>/)![1];
  const wrong = lockedOtp === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await send("email-otp/reset-password", { email, otp: wrong, password: nextPassword })).status, 400);
  assert.equal((await send("email-otp/reset-password", { email, otp: lockedOtp, password: nextPassword })).status, 403, "Five wrong attempts invalidate the code");
});

test("registration email policy rejects blocked or uncheckable domains before creating users, trials or mail", async () => {
  const sent: { email: string; html: string }[] = [];
  const checked: string[] = [];
  let trials = 0;
  const configured = configuredAuth(sent, async () => 0, async () => { trials++; }, async email => {
    checked.push(email);
    return email.endsWith("@example.com") ? "reserved" : email.endsWith("@maxxspace.com") ? "disposable" : email.endsWith("@dnsfail.co.id") ? "unavailable" : null;
  });
  const instance = betterAuth({ ...configured, database: memoryAdapter({ user: [], session: [], account: [], verification: [] }), secret: randomBytes(32).toString("base64"), rateLimit: { enabled: false }, logger: { disabled: true } });
  const context = await instance.$context;
  const password = randomBytes(24).toString("base64");
  for (const [email, status] of [["test@example.com", 400], ["test@maxxspace.com", 400], ["test@dnsfail.co.id", 503]] as const) {
    const response = await instance.handler(request("sign-up/email", JSON.stringify({ email, password, name: "Test" }), { origin: "http://localhost:3000" }));
    assert.equal(response.status, status);
    assert.equal(await context.internalAdapter.findUserByEmail(email), null);
  }
  assert.equal(sent.length, 0); assert.equal(trials, 0);
  const accepted = await instance.handler(request("sign-up/email", JSON.stringify({ email: "Permanent@Gmail.com", password, name: "Test" }), { origin: "http://localhost:3000" }));
  assert.equal(accepted.status, 200); assert.equal(accepted.headers.get("set-cookie"), null);
  assert.equal(checked.at(-1), "permanent@gmail.com"); assert.equal(trials, 1);
  assert.equal((await context.internalAdapter.findUserByEmail("permanent@gmail.com"))?.user.emailVerified, false);
});

test("trial infrastructure failure leaves email unverified and a fresh OTP can finish verification", async () => {
  const sent: { email: string; html: string }[] = [];
  let failTrial = false;
  const configured = configuredAuth(sent, async () => 0, async () => { if (failTrial) throw new Error("Trial database unavailable"); });
  const instance = betterAuth({ ...configured, database: memoryAdapter({ user: [], session: [], account: [], verification: [] }), secret: randomBytes(32).toString("base64"), rateLimit: { enabled: false }, logger: { disabled: true } });
  const email = "trial-repair@example.invalid";
  const password = randomBytes(24).toString("base64");
  const send = (path: string, body: object) => instance.handler(request(path, JSON.stringify(body), { origin: "http://localhost:3000" }));
  assert.equal((await send("sign-up/email", { email, password, name: "Test" })).status, 200);
  const otp = sent.at(-1)!.html.match(/<strong>(\d{6})<\/strong>/)![1];
  failTrial = true;
  assert.equal((await send("email-otp/verify-email", { email, otp })).status, 500);
  const context = await instance.$context;
  assert.equal((await context.internalAdapter.findUserByEmail(email))?.user.emailVerified, false);
  assert.equal((await send("sign-in/email", { email, password })).status, 403);
  failTrial = false;
  assert.equal((await send("email-otp/send-verification-otp", { email, type: "email-verification" })).status, 200);
  const freshOtp = sent.at(-1)!.html.match(/<strong>(\d{6})<\/strong>/)![1];
  assert.equal((await send("email-otp/verify-email", { email, otp: freshOtp })).status, 200);
  assert.equal((await send("sign-in/email", { email, password })).status, 200);
});

test("reset recipient throttling cannot be bypassed by the general OTP sender or malformed inputs", async () => {
  const sent: { email: string; html: string }[] = [];
  const checks: { email: string; action: string }[] = [];
  const configured = configuredAuth(sent, async (email, action) => { checks.push({ email, action }); return 60; });
  const instance = betterAuth({ ...configured, database: memoryAdapter({ user: [], session: [], account: [], verification: [] }), secret: randomBytes(32).toString("base64"), rateLimit: { enabled: false } });
  const send = (path: string, body: object) => instance.handler(request(path, JSON.stringify(body), { origin: "http://localhost:3000" }));
  for (const path of ["email-otp/request-password-reset", "email-otp/send-verification-otp"]) {
    const response = await send(path, { email: " Account@Example.invalid ", type: "forget-password" });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), "60");
  }
  assert.equal(JSON.stringify(checks), JSON.stringify([{ email: "account@example.invalid", action: "send" }, { email: "account@example.invalid", action: "send" }]));
  assert.equal((await send("email-otp/request-password-reset", { email: "invalid" })).status, 400);
  for (const otp of ["12345", "abcdef", 123456]) {
    assert.equal((await send("email-otp/reset-password", { email: "account@example.invalid", otp, password: "a valid password" })).status, 400);
  }
  assert.equal(checks.length, 2, "Malformed input is rejected before touching reset quota");
  assert.equal(sent.length, 0);
});

test("unverified login offers verification without sending mail or creating a session", async () => {
  type View = { type: unknown; props: Record<string, unknown> };
  function nodes(value: unknown): View[] {
    if (Array.isArray(value)) return value.flatMap(nodes);
    if (!value || typeof value !== "object" || !("props" in value)) return [];
    const view = value as View;
    return [view, ...nodes(view.props.children)];
  }
  const state: unknown[] = [];
  const redirects: string[] = [];
  const submitted: Array<{ email: string; password: string }> = [];
  let cursor = 0;
  let notices = 0;
  let code = "EMAIL_NOT_VERIFIED";
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const component = load("src/presentation/features/auth/auth-form.tsx", {
    react: { useState: (initial: unknown) => {
      const index = cursor++;
      if (index === state.length) state.push(initial);
      return [state[index], (value: unknown) => { state[index] = value; }];
    } },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "next/link": { default: "link" },
    "next/navigation": { useRouter: () => ({ replace: (path: string) => redirects.push(path), refresh() {} }), useSearchParams: () => new URLSearchParams() },
    "lucide-react": { Loader2: "loader" },
    "@/infrastructure/auth/auth-client": {
      authClient: { signIn: { email: async (body: { email: string; password: string }) => { submitted.push(body); return { error: { code, message: "Sign-in refused" } }; } } },
      notifyAuthStateChanged: () => { notices++; },
    },
    "@/shared/lib/safe-redirect": { safeRedirectPath: () => "/dashboard" },
    "@/presentation/ui/brand-logo": { BrandLockup: "brand", BRAND_NAME: "CoinSecret" },
    "@/presentation/hooks/use-translate": { useT: () => ({ t: (key: string) => key }) },
    "@/presentation/ui/password-field": { PasswordField: "password" },
    "@/presentation/features/auth/google-mark": { GoogleMark: "google-mark" },
    "@/core/domain/access/subscription": subscriptionRules,
  }, { URLSearchParams }).AuthForm as (props: { mode: string }) => unknown;
  const render = () => { cursor = 0; return nodes(component({ mode: "login" })); };
  const input = render().find((view) => view.type === "input" && view.props.type === "email")!;
  (input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: " verify+tag@example.invalid " } });
  const password = render().find((view) => view.type === "password")!;
  (password.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "unchanged-test-password" } });
  const submit = () => (render().find((view) => view.type === "form")!.props.onSubmit as (event: { preventDefault(): void }) => Promise<void>)({ preventDefault() {} });
  await submit();
  const link = render().find((view) => view.type === "link" && String(view.props.href).startsWith("/verify-email"));
  assert.ok(link);
  assert.equal(link.props.href, "/verify-email?email=verify%2Btag%40example.invalid");
  assert.equal(submitted[0].email, "verify+tag@example.invalid");
  assert.equal(submitted[0].password, "unchanged-test-password");
  assert.equal(redirects.length, 0);
  assert.equal(notices, 0);
  code = "INVALID_EMAIL_OR_PASSWORD";
  await submit();
  assert.equal(render().some((view) => String(view.props.href).startsWith("/verify-email")), false);
  assert.equal(redirects.length, 0);
  assert.equal(notices, 0);
});
