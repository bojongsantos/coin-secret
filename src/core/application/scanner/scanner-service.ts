import type { ActiveSetup, ActiveSetupPort } from "@/core/application/ports/active-setup-port";
import type { MarketDataPort } from "@/core/application/ports/market-data-port";
import { extendPublishedHistory, createTickerBatches, loadMarketSnapshot, sourcesForMarketData } from "@/core/application/market-data/source-selection";
import { verifiedHistory } from "@/core/application/market-data/verified-history";
import { validLimitSide } from "@/core/application/scanner/supply-demand-scan-service";
import type { PublishedBoard } from "@/core/application/scanner/published-board-service";
import { visibleSignalsFor } from "@/core/domain/analysis/signal-display";
import { setupSignature } from "@/core/domain/analysis/setup-signature";
import { createScanCache } from "@/core/application/scanner/scan-cache";
import { emaSeries, rsiSeries } from "@/core/domain/analysis/analysis-engine";
import {
  detectSupplyDemand,
  publishedScanLimit,
  readPublishedSetup,
  ZONE_SCAN_WINDOW,
} from "@/core/domain/analysis/supply-demand";
import type { ScannerOpportunity, Timeframe } from "@/core/domain/models";
import { mapConcurrent } from "@/shared/lib/async";

const SCAN_TIMEFRAME: Timeframe = "15m";

export interface ScanResult {
  stale?: boolean;
  refreshing?: boolean;
  opportunities: ScannerOpportunity[];
  total: number;
  scannedAt: string;
  errors: string[];
}

/** The default scanner is a different view of the published signals, not a second price replay. */
export function scannerFromBoard(board: PublishedBoard, symbols: readonly string[], extended: boolean): ScanResult {
  const { result } = board;
  const allowed = new Set(symbols);
  const market = new Map(result.market.map(row => [row.symbol, row]));
  const { demand, supply } = visibleSignalsFor(result, true);
  const sorted = [...demand, ...supply].filter(hit => allowed.has(hit.symbol))
    .sort((a, b) => Number(!!a.verificationPending) - Number(!!b.verificationPending) || b.confidence - a.confidence);
  const opportunities = (extended ? sorted : sorted.slice(0, 2)).map((hit, index): ScannerOpportunity => {
    const row = market.get(hit.symbol);
    // A pinned plan can be on another market. Never fill a missing quote from that market.
    const summary = hit.exchange && row?.exchange === hit.exchange ? row : undefined;
    const price = hit.lastPrice ?? summary?.price ?? null;
    const verificationPending = hit.verificationPending || price === null;
    return {
      signature: setupSignature(hit), rank: index + 1, timeframe: hit.timeframe,
      verificationPending,
      pair: {
        symbol: hit.symbol, base: hit.base, name: hit.base, quote: "USDT", price,
        change24h: hit.lastPrice !== undefined ? hit.change24h : summary?.change24h ?? null,
      },
      confidence: hit.confidence, setup: hit.direction,
      pattern: hit.zoneType === "demand" ? "Demand Zone" : "Supply Zone",
      sparkline: summary?.sparkline.length ? summary.sparkline : hit.sparkline24h ?? [],
      ...(verificationPending ? {} : {
        status: hit.status, entry: hit.entry, zoneTop: hit.zoneTop, zoneBottom: hit.zoneBottom,
      }),
    };
  });
  return {
    opportunities, total: sorted.length, scannedAt: result.scannedAt,
    stale: board.stale, refreshing: board.refreshing,
    errors: result.errors.filter(message => allowed.has(message.split(":", 1)[0])),
  };
}

function sparkline(candles: { close: number }[], points = 14): number[] {
  const n = candles.length;
  const step = Math.max(1, Math.floor(n / points));
  const out: number[] = [];
  for (let i = n - points * step; i < n; i += step) {
    if (i >= 0) out.push(candles[i].close);
  }
  while (out.length < points) out.push(candles[candles.length - 1]?.close ?? 0);
  return out;
}

export interface ScannerOptions {
  /** Where published setups live; see `runSdScan` for why this matters. */
  activeSetups?: ActiveSetupPort;
}

/**
 * The opportunities board.
 *
 * Reads the same published setups the signals table does. Detecting for itself
 * meant this page could call a symbol a short at 77% while the dashboard,
 * looking at the plan actually published for it, called it a filled long at
 * 51%. Two scanners are already one too many; two answers is worse.
 */
export async function runScanner(
  marketData: MarketDataPort,
  symbols: string[],
  options: ScannerOptions = {},
): Promise<ScanResult> {
  const errors: string[] = [];
  const sources = sourcesForMarketData(marketData);
  const signal = AbortSignal.timeout(40_000);
  // With a publication store, only committed slots are selectable. A symbol
  // can have distinct 15m, 1H and 4H plans with different directions or feeds.
  const slots: { symbol: string; held?: ActiveSetup }[] = options.activeSetups
    ? (await options.activeSetups.loadActive(symbols, signal)).map((held) => ({ symbol: held.symbol, held }))
    : symbols.map((symbol) => ({ symbol }));
  const tickersBySource = createTickerBatches(sources, symbols, signal);
  const results = await mapConcurrent(
    slots,
    async ({ symbol, held }, idx) => {
      try {
        // A published setup is read on its own chart, so this page cannot
        // disagree with the board about which trade a symbol is carrying.
        if (held?.exchange === null) return null;
        const timeframe = held?.timeframe ?? SCAN_TIMEFRAME;
        // A held plan is replayed from the bar its zone formed on, so the
        // window has to reach that far back; without it this page read the
        // same setup differently from the board.
        const limit = held ? publishedScanLimit(held.zoneBaseTime, timeframe) : ZONE_SCAN_WINDOW;
        const query = { symbol, timeframe, limit, signal };
        const { candles, ticker, exchange, marketData: pinned } = await loadMarketSnapshot(
          sources, query, held?.exchange ?? undefined, tickersBySource,
        );
        const history = held ? await extendPublishedHistory(pinned, query, candles, held.zoneBaseTime) : candles;
        const replay = held ? await verifiedHistory(pinned, history, held, signal) : history;
        if (!replay.length) throw new Error("Published setup history incomplete");
        const sd = detectSupplyDemand(candles);
        const published = held ? readPublishedSetup(replay, held, replay.at(-1)!.close).setup : null;
        // A missing/finished held plan is not permission to substitute a newly
        // detected trade on this board before the publisher commits it.
        const setup = held ? published : sd.setup;
        if (!setup || (exchange === "bitunix" && setup.status === "Limit Order" && !validLimitSide(setup, ticker.lastPrice))) return null;

        const price = ticker.lastPrice;
        const base = symbol.replace(/USDT$/, "");
        const closes = candles.map((candle) => candle.close);
        const last = candles.at(-1);
        const ema20 = emaSeries(closes, 20).at(-1) ?? price;
        const ema50 = emaSeries(closes, 50).at(-1) ?? price;
        const rsi = rsiSeries(closes, 14).at(-1) ?? 50;
        const recentVolume = candles.slice(-20);
        const averageVolume =
          recentVolume.reduce((sum, candle) => sum + candle.volume, 0) /
          Math.max(1, recentVolume.length);
        const volumeRatio = last ? last.volume / Math.max(1, averageVolume) : 0;

        return {
          value: {
            ...(held ? { signature: setupSignature(held) } : {}),
            rank: idx + 1,
            pair: {
              symbol,
              base,
              quote: "USDT",
              name: base,
              price,
              change24h: ticker.priceChangePercent,
            },
            confidence: setup.confidence,
            pattern: setup.zone.type === "demand" ? "Demand Zone" : "Supply Zone",
            timeframe,
            setup: setup.direction,
            sparkline: sparkline(candles),
            status: setup.status || "Limit Order",
            rsi,
            ema20,
            ema50,
            volumeRatio,
            entry: setup.entry,
            support: sd.support,
            resistance: sd.resistance,
            zoneTop: setup.zone.top,
            zoneBottom: setup.zone.bottom,
            narrowness: setup.zone.narrowness,
            strength: setup.zone.strength,
            touches: setup.zone.touches,
          } satisfies ScannerOpportunity,
          error: null,
          symbol,
        };
      } catch {
        return { value: null, error: "Market data unavailable", symbol };
      }
    },
    8,
  );

  const opportunities: ScannerOpportunity[] = [];
  results.forEach((result) => {
    if (!result) return;
    if (result.value) opportunities.push(result.value);
    if (result.error) {
      errors.push(`${result.symbol}: ${result.error}`);
    }
  });

  opportunities.sort((a, b) => b.confidence - a.confidence);
  opportunities.forEach((opportunity, index) => {
    opportunity.rank = index + 1;
  });

  return {
    opportunities,
    total: opportunities.length,
    scannedAt: new Date().toISOString(),
    errors: [...new Set(errors)],
  };
}

const cachedScan = createScanCache<ScanResult>(60_000);

export function runScannerCached(
  marketData: MarketDataPort,
  symbols: string[],
  force = false,
  options: ScannerOptions = {},
): Promise<ScanResult> {
  return cachedScan(marketData, symbols, force, options.activeSetups, () => runScanner(marketData, symbols, options));
}
