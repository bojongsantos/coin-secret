import { createFixedWindowLimiter } from "@/core/application/rate-limit/fixed-window";
import { isValidBinanceSymbol } from "@/core/domain/market/symbol";
import { isValidCandle } from "@/core/domain/market/candles";
import { isTimeframe, TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import { bitunixMarketData, fetchBitunixChartKlines, fetchBitunixChartTicker } from "@/infrastructure/market-data/bitunix-client";
import { readBitunixLiveCandle } from "@/infrastructure/market-data/bitunix-live-candle";
import { getRequestIp, tooManyRequests } from "@/shared/server/http";

export const runtime = "nodejs";
const limiter = createFixedWindowLimiter({ limit: 55, windowMs: 60_000 });

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const symbol = query.get("symbol") ?? "";
  const timeframe = query.get("timeframe");
  const includeTicker = query.get("includeTicker") === "1";
  const limit = Number(query.get("limit") ?? 200);
  const startTime = Number(query.get("startTime") ?? 0);
  const endTime = Number(query.get("endTime") ?? Date.now());
  const interval = isTimeframe(timeframe) ? TIMEFRAME_SECONDS[timeframe] * 1_000 : 0;
  if (!isValidBinanceSymbol(symbol) || ((timeframe !== null || includeTicker) && !isTimeframe(timeframe))
    || !Number.isSafeInteger(limit) || limit < 1 || limit > 1_000
    || !Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime)
    || startTime < 0 || endTime < startTime || endTime > Date.now() + Math.max(interval, 60_000)) {
    return Response.json({ error: "Invalid market request" }, { status: 400 });
  }

  const decision = limiter.check(getRequestIp(request) ?? "anonymous");
  if (!decision.allowed) return tooManyRequests(decision.retryAfterSeconds);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]);
  try {
    if (isTimeframe(timeframe)) {
      const barStart = Math.floor(Date.now() / interval) * interval;
      const includeLive = startTime <= barStart && endTime >= barStart;
      // The initial chart competes with the scanner. Periodic tail repairs keep normal priority.
      const readTicker = query.has("startTime") ? bitunixMarketData.fetchTicker24h : fetchBitunixChartTicker;
      const [closed, live, ticker] = await Promise.all([
        startTime < barStart
          ? fetchBitunixChartKlines({
            symbol, timeframe, limit, signal,
            startTime: query.has("startTime") ? startTime : undefined,
            endTime: query.has("endTime") ? Math.min(endTime, barStart - 1) : undefined,
          })
          : Promise.resolve([]),
        includeLive ? readBitunixLiveCandle(symbol, timeframe) : Promise.resolve(undefined),
        includeTicker ? readTicker(symbol, signal) : undefined,
      ]);
      const history = includeLive ? closed.filter(bar => bar.time * 1_000 < barStart) : closed;
      const previous = history.at(-1);
      const previousClose = previous && previous.time * 1_000 === barStart - interval ? previous.close : undefined;
      // Keep the traded range intact, even when the venue carries the previous close across a gap.
      const bars = live && live.time * 1_000 === barStart && isValidCandle(live, previousClose)
        ? [...history, live].slice(-limit)
        : history;
      if (includeTicker && (!bars.length || (!query.has("startTime") && !history.length) || ticker?.symbol !== symbol)) {
        throw new Error("Incomplete Bitunix chart snapshot");
      }
      return Response.json(includeTicker ? { candles: bars, ticker } : bars, {
        headers: { "Cache-Control": "public, s-maxage=2, max-age=1" },
      });
    }
    const data = await bitunixMarketData.fetchTicker24h(symbol, signal);
    return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=5, max-age=2" } });
  } catch {
    return Response.json({ error: "Bitunix market data unavailable" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
