import type {
  ActiveSetup,
  ActiveSetupPort,
} from "@/core/application/ports/active-setup-port";
import type { MarketDataPort } from "@/core/application/ports/market-data-port";
import { extendPublishedHistory, createTickerBatches, loadMarketSnapshot, sourcesForMarketData } from "@/core/application/market-data/source-selection";
import type { MarketExchange } from "@/core/domain/market/exchange";
import { createScanCache } from "@/core/application/scanner/scan-cache";
import {
  ACTIVE_SETUP_STATUSES,
  detectSupplyDemand,
  publishedScanLimit,
  readPublishedSetup,
  ZONE_SCAN_WINDOW,
  type SdResult,
} from "@/core/domain/analysis/supply-demand";
import type { Candle, MarketTicker, SetupDirection, Timeframe } from "@/core/domain/models";
import { includeBitunixPreview } from "@/core/domain/analysis/signal-display";
import { mapConcurrent } from "@/shared/lib/async";

/** The timeframe a symbol's sparkline and 24h figures are drawn from. */
export const SD_SCAN_TIMEFRAME: Timeframe = "15m";
const SD_SCAN_BUDGET_MS = 40_000;

/**
 * Timeframes the scanner looks for setups on.
 *
 * Held to the two fastest charts on purpose. A setup on the daily can sit
 * unresolved for a week before anyone learns whether it was right, which buys
 * a slower read at the cost of most of the board being unactionable; the
 * product is worth more with more setups that settle inside a session.
 *
 * Ordered slowest-first so the tie-break below prefers the timeframe that took
 * longer to form.
 */
export const SD_SETUP_TIMEFRAMES: readonly Timeframe[] = ["1H", "15m"];

/**
 * Ranks two candidates for the same symbol.
 *
 * Confidence decides it. When two timeframes agree that closely, the slower
 * one is the sturdier read — it is built from more market and invalidates
 * less often — so `SD_SETUP_TIMEFRAMES` order breaks the tie.
 */
function betterCandidate(a: SdScanHit, b: SdScanHit): SdScanHit {
  if (b.confidence !== a.confidence) return b.confidence > a.confidence ? b : a;
  return SD_SETUP_TIMEFRAMES.indexOf(b.timeframe) < SD_SETUP_TIMEFRAMES.indexOf(a.timeframe) ? b : a;
}

export interface SdScanHit {
  publishedAt?: number;
  exchange?: MarketExchange | null;
  symbol: string;
  base: string;
  timeframe: Timeframe;
  zoneType: "supply" | "demand";
  strength: string;
  confidence: number;
  direction: "long" | "short";
  entry: number;
  target1: number;
  target2: number;
  stopLoss: number;
  /** Open time of the bar the zone formed on — the setup's stable identity. */
  zoneBaseTime: number;
  zoneTop: number;
  zoneBottom: number;
  change24h: number;
  volume24h: number;
  zones: number;
  status: string;
}

export interface SdMarketSnapshot {
  exchange?: MarketExchange | null;
  symbol: string;
  price: number;
  change24h: number;
  volume24h: number;
  sparkline: number[];
}

export interface SdScanResult {
  demand: SdScanHit[];
  supply: SdScanHit[];
  market: SdMarketSnapshot[];
  demandTotal: number;
  supplyTotal: number;
  scannedAt: string;
  errors: string[];
}

export function signalBucket(hit: Pick<SdScanHit, "direction">): "demand" | "supply" {
  return hit.direction === "long" ? "demand" : "supply";
}

/** Turns a detected or stored setup into a table row. */
function toHit(
  input: {
    publishedAt?: number;
    exchange?: MarketExchange | null;
    symbol: string;
    timeframe: Timeframe;
    zoneType: "supply" | "demand";
    strength: string;
    confidence: number;
    direction: SdScanHit["direction"];
    entry: number;
    target1: number;
    target2: number;
    stopLoss: number;
    zoneBaseTime: number;
    zoneTop: number;
    zoneBottom: number;
    zones: number;
    status: string;
  },
  ticker: { priceChangePercent: number; quoteVolume: number } | undefined,
): SdScanHit {
  return {
    ...input,
    base: input.symbol.replace(/USDT$/, "") || input.symbol,
    change24h: ticker?.priceChangePercent ?? 0,
    volume24h: ticker?.quoteVolume ?? 0,
  };
}

export interface SdScanOptions {
  /**
   * Where published setups live.
   *
   * Without it the scan is stateless and picks the best zone it can see, which
   * is the behaviour that replaced live trading plans on every refresh.
   */
  activeSetups?: ActiveSetupPort;
  unsupported?: ReadonlySet<string>;
}

/**
 * One pass over the board.
 *
 * A symbol that already carries a published setup is re-read, never
 * re-chosen: its stored levels are what the reader is trading, and only price
 * may change its status. Only once price has finished the setup — target,
 * stop, or missed — is the symbol free to carry a new one.
 */
export async function runSdScan(
  marketData: MarketDataPort,
  symbols: string[],
  options: SdScanOptions = {},
): Promise<SdScanResult> {
  const errors: string[] = [];
  const deadline = AbortSignal.timeout(SD_SCAN_BUDGET_MS);
  const sources = sourcesForMarketData(marketData);
  const stage = (name: "metadata" | "market" | "persist") => {
    const startedAt = performance.now();
    console.info("[signals.scan]", { stage: name, status: "started", symbolCount: symbols.length });
    return () => console.info("[signals.scan]", {
      stage: name,
      status: "completed",
      elapsedMs: Math.round(performance.now() - startedAt),
      symbolCount: symbols.length,
      failureCount: errors.length,
    });
  };
  const metadataComplete = stage("metadata");
  const [stored, retiredZones] = await Promise.all([
    options.activeSetups?.loadActive(symbols, deadline) ?? Promise.resolve([]),
    options.activeSetups?.loadRetiredZones(symbols, deadline) ?? Promise.resolve([]),
  ]);
  metadataComplete();
  const tickersBySource = createTickerBatches(sources, symbols, deadline);
  const tickerMap = new Map<string, MarketTicker & { exchange: MarketExchange | null }>();
  const sparklineMap = new Map<string, number[]>();
  const demand: SdScanHit[] = [];
  const supply: SdScanHit[] = [];
  const changed: ActiveSetup[] = [];

  const active = new Map(stored.map((entry) => [entry.symbol, entry]));
  // Zones these symbols have already finished. The detector keeps offering
  // them back — it re-measures the same base bar on every pass — and a base
  // bar is a setup's identity, so publishing one again is not a new setup but
  // the old one reopened.
  const retired = new Set(
    retiredZones.map((zone) => zoneKey(zone.symbol, zone.timeframe, zone.direction, zone.zoneBaseTime)),
  );

  const marketComplete = stage("market");
  await mapConcurrent(
    symbols,
    async (symbol) => {
      try {
        deadline.throwIfAborted();
        const held = active.get(symbol);
        const unsupported = options.unsupported?.has(symbol);
        // The sparkline and the 24h figures always come from the fast chart,
        // whatever timeframe the setup itself lives on.
        const snapshot = await loadMarketSnapshot(sources, {
          symbol,
          timeframe: SD_SCAN_TIMEFRAME,
          limit: ZONE_SCAN_WINDOW,
          signal: deadline,
        }, held?.exchange ?? (unsupported ? "binance" : undefined), tickersBySource);
        const { candles: fast, marketData: pinnedData, exchange, ticker } = snapshot;
        tickerMap.set(symbol, { ...ticker, exchange });
        sparklineMap.set(symbol, fast.slice(-96).map((candle) => candle.close));

        // Old rows did not record an exchange. Keep the committed plan and
        // status, but never manufacture a new outcome using another feed.
        if (held?.exchange === null) {
          const hit = toHit({ ...held, exchange: null, zoneType: held.direction === "long" ? "demand" : "supply", strength: "tested", zones: 1 }, ticker);
          if (signalBucket(hit) === "demand") demand.push(hit);
          else supply.push(hit);
          return;
        }
        // A setup on a timeframe the scanner no longer reads is let go rather
        // than nursed to its conclusion: the board exists to show what can be
        // acted on now, and nothing else would ever refresh those symbols.
        if (held && SD_SETUP_TIMEFRAMES.includes(held.timeframe)) {
          // Reach back to the bar the zone formed on. Read against a window
          // that starts after it, the replay begins mid-trade and answers for
          // a different setup — which is how this table kept advertising
          // plans price had already invalidated while the chart, loading more
          // history, refused to draw them.
          const limit = publishedScanLimit(held.zoneBaseTime, held.timeframe);
          const recent =
            held.timeframe === SD_SCAN_TIMEFRAME && limit <= ZONE_SCAN_WINDOW
              ? fast
              : await pinnedData.fetchKlines({
                  symbol,
                  timeframe: held.timeframe,
                  limit,
                  signal: deadline,
                });
          const candles = await extendPublishedHistory(pinnedData,
            { symbol, timeframe: held.timeframe, limit, signal: deadline }, recent, held.zoneBaseTime);
          const price = candles.at(-1)?.close ?? held.entry;
          const reading = readPublishedSetup(candles, held, price);
          // No reading means the setup outran the deepest window we can fetch.
          // Its stored status stands rather than being overwritten by a guess.
          if (reading.status === null) {
            errors.push(`${symbol}: Published setup history incomplete`);
            return;
          }
          if (reading.status && reading.status !== held.status) {
            changed.push({ ...held, status: reading.status });
          }

          const setup = reading.setup;
          if (setup) {
            const hit = toHit(
              {
                symbol,
                publishedAt: held.publishedAt,
                exchange,
                timeframe: held.timeframe,
                zoneType: setup.zone.type,
                strength: setup.zone.strength,
                confidence: setup.confidence,
                direction: setup.direction,
                entry: setup.entry,
                target1: setup.target1,
                target2: setup.target2,
                stopLoss: setup.stopLoss,
                zoneBaseTime: held.zoneBaseTime,
                zoneTop: setup.zone.top,
                zoneBottom: setup.zone.bottom,
                zones: 1,
                status: setup.status,
              },
              ticker,
            );
            if (signalBucket(hit) === "demand") demand.push(hit);
            else supply.push(hit);
            return;
          }
          // Finished. The symbol is free to carry a new setup again — but not
          // the one that just ended. The detector re-measures a zone on every
          // pass, so the same base bar comes back with slightly different
          // levels a few minutes later, and since identity is the zone's base
          // bar the republish lands on the same row and overwrites the status
          // that had just closed it. WALUSDT rose from the dead on every scan
          // this way: released at "Invalidated (SL hit)" and re-published as
          // "Filled" with a stop a fraction wider than the one price had
          // already taken out.
          // Finished on this pass. Remembered immediately so the fall-through
          // below cannot re-publish it before the store has been written.
          retired.add(zoneKey(symbol, held.timeframe, held.direction, held.zoneBaseTime));
          // Commit the outcome on its original feed. A later scan can publish
          // the replacement on the currently selected exchange.
          if (snapshot.pinnedOnly) return;
        }

        // Nothing held: look across every timeframe and take the best read.
        if (unsupported) return;
        let best: SdScanHit | null = null;
        for (const timeframe of SD_SETUP_TIMEFRAMES) {
          const candles =
            timeframe === SD_SCAN_TIMEFRAME
              ? fast
              : await pinnedData
                  .fetchKlines({ symbol, timeframe, limit: ZONE_SCAN_WINDOW, signal: deadline })
                  .catch((error) => {
                    if (deadline.aborted) throw error;
                    errors.push(`${symbol}: ${timeframe} candles unavailable`);
                    return [] as Candle[];
                  });
          if (candles.length === 0) continue;

          const sd: SdResult = detectSupplyDemand(candles, { pendingOnly: options.activeSetups !== undefined });
          const setup = sd.setup;
          if (!setup) continue;
          if (retired.has(zoneKey(symbol, timeframe, setup.direction, setup.zone.baseTime))) continue;
          if (!ACTIVE_SETUP_STATUSES.includes(setup.status as (typeof ACTIVE_SETUP_STATUSES)[number])) {
            continue;
          }

          const candidate = toHit(
            {
              symbol,
              exchange,
              timeframe,
              zoneType: setup.zone.type,
              strength: setup.zone.strength,
              confidence: setup.confidence,
              direction: setup.direction,
              entry: setup.entry,
              target1: setup.target1,
              target2: setup.target2,
              stopLoss: setup.stopLoss,
              zoneBaseTime: setup.zone.baseTime,
              zoneTop: setup.zone.top,
              zoneBottom: setup.zone.bottom,
              zones: sd.zones.length,
              status: setup.status,
            },
            ticker,
          );
          best = best === null ? candidate : betterCandidate(best, candidate);
        }

        if (!best) return;
        changed.push({
          symbol: best.symbol,
          exchange: best.exchange,
          timeframe: best.timeframe,
          direction: best.direction,
          entry: best.entry,
          target1: best.target1,
          target2: best.target2,
          stopLoss: best.stopLoss,
          confidence: best.confidence,
          zoneTop: best.zoneTop,
          zoneBottom: best.zoneBottom,
          zoneBaseTime: best.zoneBaseTime,
          status: best.status,
        });
        if (signalBucket(best) === "demand") demand.push(best);
        else supply.push(best);
      } catch (error) {
        errors.push(deadline.aborted ? `${symbol}: Scan deadline exceeded` : `${symbol}: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    16,
  );
  marketComplete();

  const persistComplete = stage("persist");
  if (options.activeSetups && changed.length > 0) {
    await options.activeSetups.persist(changed, deadline);
  }
  persistComplete();

  const byVolume = (a: SdScanHit, b: SdScanHit) => b.volume24h - a.volume24h;
  demand.sort(byVolume);
  supply.sort(byVolume);

  return {
    demand,
    supply,
    market: symbols.flatMap((symbol) => {
      const ticker = tickerMap.get(symbol);
      return ticker ? [{
      symbol: ticker.symbol,
      exchange: ticker.exchange,
      price: ticker.lastPrice,
      change24h: ticker.priceChangePercent,
      volume24h: ticker.quoteVolume,
      sparkline: sparklineMap.get(ticker.symbol) ?? [],
      }] : [];
    }),
    demandTotal: demand.length,
    supplyTotal: supply.length,
    scannedAt: new Date().toISOString(),
    errors,
  };
}

export interface TopSetup {
  hit: SdScanHit;
  rank: number;
}

export function rankTopSetups(result: SdScanResult, limit = 5): TopSetup[] {
  const all = [...result.demand, ...result.supply];
  const live = all.filter((hit) =>
    ACTIVE_SETUP_STATUSES.includes(hit.status as (typeof ACTIVE_SETUP_STATUSES)[number]),
  );
  const pool = live.length > 0 ? live : all;

  // Confidence decides, and freshness only separates a tie. It used to be a
  // gate: setups had to be "fresh" to be ranked at all. Once published setups
  // began carrying their own state they all read as "tested", so the gate
  // emptied the pool and a strip promising five names showed two.
  const ranked = [...pool].sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    const freshness = Number(b.strength === "fresh") - Number(a.strength === "fresh");
    if (freshness !== 0) return freshness;
    return b.volume24h - a.volume24h;
  });

  const symbols = new Set<string>();
  const unique = ranked
    .filter((hit) => {
      if (symbols.has(hit.symbol)) return false;
      symbols.add(hit.symbol);
      return true;
    });
  return includeBitunixPreview(unique, limit).map((hit, index) => ({ hit, rank: index + 1 }));
}

/** A zone's identity: the same four fields the stored signature is built from. */
function zoneKey(
  symbol: string,
  timeframe: Timeframe,
  direction: SetupDirection,
  zoneBaseTime: number,
): string {
  return `${symbol}|${timeframe}|${direction}|${zoneBaseTime}`;
}

const cachedScan = createScanCache<SdScanResult>(60_000);

export function runSdScanCached(
  marketData: MarketDataPort,
  symbols: string[],
  force = false,
  options: SdScanOptions = {},
): Promise<SdScanResult> {
  return cachedScan(marketData, symbols, force, options.activeSetups, () => runSdScan(marketData, symbols, options));
}
