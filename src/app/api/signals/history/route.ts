import { TERMINAL_SETUP_STATUSES } from "@/core/domain/analysis/setup-lifecycle";
import { TIMEFRAMES } from "@/core/domain/market/timeframe";
import { MARKET_EXCHANGES } from "@/core/domain/market/exchange";
import { requireUser } from "@/infrastructure/auth/current-user";
import { canUserAccessFeature } from "@/infrastructure/auth/entitlements";
import { marketReadPrisma } from "@/infrastructure/database/prisma";
import { apiError, HttpError } from "@/shared/server/http";

export const runtime = "nodejs";
const PAGE_SIZE = 20;

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (!(await canUserAccessFeature(user, "signals"))) throw new HttpError(403, "Signals access required");
    const params = new URL(request.url).searchParams;
    const page = Number(params.get("page") ?? "1");
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000) throw new HttpError(400, "Invalid page");
    const rows = await marketReadPrisma.trackedSetup.findMany({
      where: {
        archivedAt: null, zoneBaseTime: { gt: 0 },
        timeframe: { in: [...TIMEFRAMES] }, exchange: { in: [...MARKET_EXCHANGES] },
        status: params.get("missed") === "1" ? "Missed" : { in: [...TERMINAL_SETUP_STATUSES] },
      },
      orderBy: [{ firstSeenAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1, skip: (page - 1) * PAGE_SIZE,
      select: {
        symbol: true, timeframe: true, direction: true, signature: true, firstSeenAt: true,
        status: true, entry: true, stopLoss: true, target1: true, target2: true,
      },
    });
    return Response.json({ rows: rows.slice(0, PAGE_SIZE), more: page < 1000 && rows.length > PAGE_SIZE },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const response = apiError(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
