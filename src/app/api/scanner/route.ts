import { after } from "next/server";
import { DEFAULT_WATCHLIST } from "@/config/default-watchlist";
import { createFixedWindowLimiter } from "@/core/application/rate-limit/fixed-window";
import { parseScanSymbols } from "@/core/application/scanner/scan-request";
import { runScannerCached, scannerFromBoard } from "@/core/application/scanner/scanner-service";
import { readPublishedBoard } from "@/core/application/scanner/published-board-service";
import { signalsSnapshotStore } from "@/infrastructure/persistence/signals-snapshot-store";
import { quoteMonitor } from "@/infrastructure/market-data/bitunix-monitor";
import { activeSetupStore } from "@/infrastructure/persistence/active-setup-store";
import { marketData } from "@/infrastructure/market-data/market-data-provider";
import { getCurrentUser } from "@/infrastructure/auth/current-user";
import { canUserAccessFeature } from "@/infrastructure/auth/entitlements";
import { getRequestIp, tooManyRequests } from "@/shared/server/http";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * A scan fans one inbound request out into many exchange requests, so it is
 * rate limited per client. Without this, varying the symbol list defeats the
 * result cache and turns this endpoint into an amplifier against our own
 * exchange quota.
 */
const limiter = createFixedWindowLimiter({ limit: 20, windowMs: 60_000 });

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    const decision = limiter.check(user?.id ?? getRequestIp(request) ?? "anonymous");
    if (!decision.allowed) return tooManyRequests(decision.retryAfterSeconds);

    const body = (await request.json()) as { symbols?: unknown; force?: unknown };
    const extended = await canUserAccessFeature(user, "scannerExtended");
    // Anonymous callers always scan the default list. That keeps every such
    // request on one cache key, so the fan-out cannot be multiplied by simply
    // shuffling symbols.
    const requested = user ? parseScanSymbols(body.symbols) : undefined;
    const symbols = (requested ?? DEFAULT_WATCHLIST).slice(0, extended ? 200 : 20);

    if (!requested) {
      const board = await readPublishedBoard({
        marketData, symbols: DEFAULT_WATCHLIST, activeSetups: activeSetupStore, snapshots: signalsSnapshotStore,
        force: user !== null && body.force === true, scheduleAfter: after,
      });
      quoteMonitor.remember(board.result);
      const payload = scannerFromBoard({ ...board, result: quoteMonitor.overlay(board.result) }, symbols, extended);
      return Response.json(payload, { headers: { "Cache-Control": "private, no-store" } });
    }

    // Explicit custom lists remain isolated from the shared publication.
    const result = await runScannerCached(
      marketData,
      symbols,
      user !== null && body.force === true,
      { activeSetups: activeSetupStore },
    );
    const payload = extended ? result : { ...result, opportunities: result.opportunities.slice(0, 2) };
    return Response.json(payload, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Scanner unavailable";
    const badRequest = message.startsWith("symbols");
    if (!badRequest) console.error(error);
    return Response.json(
      { error: badRequest ? message : "Scanner unavailable" },
      { status: badRequest ? 400 : 503 },
    );
  }
}
