import { createFixedWindowLimiter } from "@/core/application/rate-limit/fixed-window";
import { isValidBinanceSymbol } from "@/core/domain/market/symbol";
import { isTimeframe } from "@/core/domain/market/timeframe";
import { bitunixMarketData } from "@/infrastructure/market-data/bitunix-client";
import { getRequestIp, tooManyRequests } from "@/shared/server/http";

export const runtime = "nodejs";
const limiter = createFixedWindowLimiter({ limit: 55, windowMs: 60_000 });

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const symbol = query.get("symbol") ?? "";
  const timeframe = query.get("timeframe");
  const limit = Number(query.get("limit") ?? 200);
  const startTime = Number(query.get("startTime") ?? 0);
  const endTime = Number(query.get("endTime") ?? Date.now());
  if (!isValidBinanceSymbol(symbol) || (timeframe !== null && !isTimeframe(timeframe))
    || !Number.isSafeInteger(limit) || limit < 1 || limit > 1_000
    || !Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime)
    || startTime < 0 || endTime < startTime || endTime > Date.now() + 60_000) {
    return Response.json({ error: "Invalid market request" }, { status: 400 });
  }

  const decision = limiter.check(getRequestIp(request) ?? "anonymous");
  if (!decision.allowed) return tooManyRequests(decision.retryAfterSeconds);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]);
  try {
    const data = timeframe
      ? await bitunixMarketData.fetchKlines({
        symbol, timeframe, limit, signal,
        startTime: query.has("startTime") ? startTime : undefined,
        endTime: query.has("endTime") ? endTime : undefined,
      })
      : await bitunixMarketData.fetchTicker24h(symbol, signal);
    return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=5, max-age=2" } });
  } catch {
    return Response.json({ error: "Bitunix market data unavailable" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
