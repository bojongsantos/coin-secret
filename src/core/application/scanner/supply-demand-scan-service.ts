import type {
  ActiveSetup,
  ActiveSetupPort,
} from "@/core/application/ports/active-setup-port";
import type { MarketDataPort } from "@/core/application/ports/market-data-port";
import { extendPublishedHistory, createTickerBatches, loadMarketSnapshot, sourcesForMarketData, type MarketSnapshot } from "@/core/application/market-data/source-selection";
import type { MarketExchange } from "@/core/domain/market/exchange";
import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import { entryDistancePercent } from "@/core/domain/analysis/signal-filters";
import { createScanCache } from "@/core/application/scanner/scan-cache";
import {
  ACTIVE_SETUP_STATUSES,
  detectSupplyDemand,
  publishedScanLimit,
  readPublishedSetup,
  ZONE_SCAN_WINDOW,
  type SdResult,
} from "@/core/domain/analysis/supply-demand";
import type { MarketTicker, SetupDirection, Timeframe } from "@/core/domain/models";
import { inspectPublishedHistory } from "@/core/application/market-data/verified-history";
import { mapConcurrent } from "@/shared/lib/async";

/** The timeframe a symbol's sparkline and 24h figures are drawn from. */
export const SD_SCAN_TIMEFRAME: Timeframe = "15m";
const SD_SCAN_BUDGET_MS = 40_000;

/**
 * Timeframes the scanner looks for setups on.
 *
 * Base windows for all exchanges. Bitunix can additionally scan 4H when
 * its history has been prepared outside the database transaction.
 */
export const SD_SETUP_TIMEFRAMES: readonly Timeframe[] = ["1H", "15m"];

export interface SdScanHit {
  /** One day of closes when this plan cannot use the primary 15m market summary. */
  sparkline24h?: number[];
  /** Price on this exact plan's exchange, which may differ from the symbol's market row. */
  lastPrice?: number;
  /** Keep the last committed plan accessible, never advertise it as a fresh opportunity. */
  verificationPending?: true;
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
  scanTimeframes?: Timeframe[];
  errors: string[];
}

export function signalBucket(hit: Pick<SdScanHit, "direction">): "demand" | "supply" {
  return hit.direction === "long" ? "demand" : "supply";
}

/** Turns a detected or stored setup into a table row. */
function toHit(
  input: {
    publishedAt?: number;
    sparkline24h?: number[];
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
  ticker: MarketTicker | undefined,
): SdScanHit {
  return {
    ...input,
    ...(ticker ? { lastPrice: ticker.lastPrice } : {}),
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
 * Each symbol/timeframe with a published setup is re-read, never
 * re-chosen: its stored levels are what the reader is trading, and only price
 * may change its status. Only once price has finished the setup — target,
 * stop, or missed — is that timeframe free to carry a new one.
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
  const unresolved: { held: ActiveSetup; hit: SdScanHit }[] = [];
  const offers: { candidate: ActiveSetup; hit: SdScanHit }[] = [];

  const active = new Map(stored.map((entry) => [`${entry.symbol}|${entry.timeframe}`, entry]));
  // Zones these symbols have already finished. The detector keeps offering
  // them back — it re-measures the same base bar on every pass — and a base
  // bar is a setup's identity, so publishing one again is not a new setup but
  // the old one reopened.
  const retired = new Set(
    retiredZones.map((zone) => zoneKey(zone.symbol, zone.timeframe, zone.direction, zone.zoneBaseTime)),
  );

  const fourHour = sources.some((source) => !source.pinnedOnly && source.exchange === "bitunix"
    && source.marketData.supportsFourHourScan === true);
  const marketComplete = stage("market");
  await mapConcurrent(
    symbols,
    async (symbol) => {
      const timeframes: readonly Timeframe[] = fourHour || active.has(`${symbol}|4H`)
        ? [...SD_SETUP_TIMEFRAMES, "4H"] : SD_SETUP_TIMEFRAMES;
      const slots = timeframes.map((timeframe) => ({
        timeframe, held: active.get(`${symbol}|${timeframe}`),
      }));
      const unsupported = options.unsupported?.has(symbol);
      const pinnedOnly = (exchange: MarketExchange) => sources.some((item) => item.exchange === exchange && item.pinnedOnly);
      // Retain the previously selected feed when it is still eligible. During a
      // cutover, a legacy feed only replays its own plan, never a new sibling.
      const preferred = slots.find(({ held }) => held?.exchange && !pinnedOnly(held.exchange))?.held?.exchange
        ?? (unsupported ? "binance" : undefined);
      const snapshots = new Map<string, Promise<MarketSnapshot & { timeframe: Timeframe; limit: number }>>();
      function snapshotFor(exchange: MarketExchange | undefined, requested: Timeframe, requestedLimit: number) {
        const source = sources.find((item) => exchange ? item.exchange === exchange : !item.pinnedOnly);
        // Bitunix windows are warmed independently. A transient 15m failure
        // must not prevent a 1H or 4H read, including on the first cold pass.
        // Other feeds keep one shared 15m snapshot for venue selection.
        const independent = source?.exchange === "bitunix";
        const timeframe = independent ? requested : SD_SCAN_TIMEFRAME;
        const limit = independent ? requestedLimit : ZONE_SCAN_WINDOW;
        const key = `${exchange ?? "auto"}|${timeframe}`;
        let pending = snapshots.get(key);
        if (!pending) {
          pending = loadMarketSnapshot(sources, {
            symbol, timeframe, limit, signal: deadline,
          }, exchange, tickersBySource).then((snapshot) => {
            const previous = tickerMap.get(symbol);
            if (!previous || (!snapshot.pinnedOnly &&
              (previous.exchange !== snapshot.exchange || timeframe === SD_SCAN_TIMEFRAME))) {
              tickerMap.set(symbol, { ...snapshot.ticker, exchange: snapshot.exchange });
              sparklineMap.set(symbol, timeframe === SD_SCAN_TIMEFRAME
                ? snapshot.candles.slice(-96).map((candle) => candle.close) : []);
            }
            return { ...snapshot, timeframe, limit };
          });
          snapshots.set(key, pending);
        }
        return pending;
      }

      function add(hit: SdScanHit) {
        if (signalBucket(hit) === "demand") demand.push(hit);
        else supply.push(hit);
      }

      for (const { timeframe, held } of slots) {
        let ticker: MarketTicker | undefined;
        const preserve = () => {
          if (held) add({
            ...toHit({ ...held, zoneType: held.direction === "long" ? "demand" : "supply",
              strength: "tested", zones: 1 }, ticker),
            verificationPending: true,
          });
        };
        const selected = held?.exchange ?? preferred;
        try {
          deadline.throwIfAborted();
          const source = sources.find((item) => selected ? item.exchange === selected : !item.pinnedOnly);
          if (timeframe === "4H" && source?.exchange === "bitunix" && source.marketData.supportsFourHourScan === false) {
            preserve();
            continue;
          }
          if (source?.marketData.unavailableWindow?.(symbol, timeframe)) {
            errors.push(`${symbol}: ${timeframe} candles unavailable`);
            preserve();
            continue;
          }
          const limit = held ? publishedScanLimit(held.zoneBaseTime, timeframe) : ZONE_SCAN_WINDOW;
          const snapshot = await snapshotFor(selected, timeframe, limit);
          const { marketData: pinnedData, exchange } = snapshot;
          ticker = snapshot.ticker;
          if (held?.exchange === null) {
            // Unknown provenance cannot establish a fill or outcome.
            ticker = undefined;
            preserve();
            continue;
          }
          if (!held && (unsupported || snapshot.pinnedOnly || (timeframe === "4H" && exchange !== "bitunix"))) continue;
          const query = { symbol, timeframe, limit, signal: deadline };
          const recent = snapshot.timeframe === timeframe && limit <= snapshot.limit
            ? snapshot.candles
            : await pinnedData.fetchKlines(query);
          if (recent.length === 0) {
            errors.push(`${symbol}: ${timeframe} candles unavailable`);
            preserve();
            continue;
          }
          // Reuse the plan’s own candles if the primary 15m summary is missing or from another venue.
          const trend = () => snapshot.pinnedOnly || timeframe !== SD_SCAN_TIMEFRAME
            ? { sparkline24h: recent.slice(-86_400 / TIMEFRAME_SECONDS[timeframe]).map(bar => bar.close) }
            : {};
          if (held) {
            const history = await extendPublishedHistory(pinnedData, query, recent, held.zoneBaseTime);
            if (!history.some((bar) => bar.time === held.zoneBaseTime)) {
              errors.push(`${symbol}: Published setup history incomplete`);
              preserve();
              continue;
            }
            const candles = await inspectPublishedHistory(pinnedData, history, held, deadline);
            if (candles === "closed-unresolved") {
              // Only the publication owner can free the slot. Defer any new
              // offer to the next sweep, after the archive has committed.
              if (held.exchange === "bitunix" && held.status === "Limit Order" && options.activeSetups?.archiveUnresolved) {
                unresolved.push({ held, hit: { ...toHit({ ...held, zoneType: held.direction === "long" ? "demand" : "supply",
                  strength: "tested", zones: 1 }, ticker), verificationPending: true } });
              } else preserve();
              continue;
            }
            if (!candles.length) {
              preserve();
              continue;
            }
            const reading = readPublishedSetup(candles, held, candles.at(-1)!.close);
            if (reading.status === null) {
              errors.push(`${symbol}: Published setup history incomplete`);
              preserve();
              continue;
            }
            if (reading.status !== held.status) changed.push({ ...held, status: reading.status });
            if (reading.setup) {
              const { zone, status } = reading.setup;
              const hit = toHit({ ...held, ...trend(), exchange, zoneType: zone.type,
                strength: zone.strength, zones: 1, status }, ticker);
              // A new quote can cross a limit before the confirming candle exists.
              // Keep it visible without continuing to promote a now-passed entry.
              if (exchange === "bitunix" && status === "Limit Order" && !validLimitSide(hit, ticker.lastPrice)) {
                hit.verificationPending = true;
              }
              add(hit);
              continue;
            }
            retired.add(zoneKey(symbol, timeframe, held.direction, held.zoneBaseTime));
            if (snapshot.pinnedOnly || unsupported || (timeframe === "4H" && (!fourHour || exchange !== "bitunix"))) continue;
          }

          const sd: SdResult = detectSupplyDemand(recent, {
            pendingOnly: options.activeSetups !== undefined,
            orderPriceDecimals: pinnedData.orderPriceDecimals?.(symbol),
            canPublish: exchange === "bitunix" ? (plan) => validLimitSide(plan, snapshot.ticker.lastPrice) : undefined,
            excludeZone: (direction, baseTime) => retired.has(zoneKey(symbol, timeframe, direction, baseTime)),
          });
          const setup = sd.setup;
          if (!setup) continue;
          if (!ACTIVE_SETUP_STATUSES.includes(setup.status as (typeof ACTIVE_SETUP_STATUSES)[number])) continue;

          const candidate: ActiveSetup = {
            symbol, timeframe, exchange, direction: setup.direction, entry: setup.entry,
            target1: setup.target1, target2: setup.target2, stopLoss: setup.stopLoss,
            confidence: setup.confidence, zoneTop: setup.zone.top, zoneBottom: setup.zone.bottom,
            zoneBaseTime: setup.zone.baseTime, status: setup.status,
          };
          const hit = toHit({ ...candidate, ...trend(), zoneType: setup.zone.type,
            strength: setup.zone.strength, zones: sd.zones.length }, ticker);
          if (exchange === "bitunix" && options.activeSetups) offers.push({ candidate, hit });
          else {
            changed.push(candidate);
            add(hit);
          }
        } catch {
          const reason = selected ? `${selected} market data unavailable` : "Market data unavailable";
          errors.push(deadline.aborted ? `${symbol}: Scan deadline exceeded` : `${symbol}: ${timeframe} ${reason}`);
          preserve();
        }
      }
    },
    16,
  );
  // Reprice the new offers together after slow historical replays. A quote
  // taken at the start of a scan can already be on the wrong side at commit.
  if (offers.length) {
    const venue = sources.find(source => source.exchange === "bitunix")!.marketData;
    const wanted = [...new Set(offers.map(({ candidate }) => candidate.symbol))];
    const quotes = await venue.fetchTickers24h(wanted, deadline).catch(() => []);
    const bySymbol = new Map(quotes.map(row => [row.symbol, row]));
    for (const symbol of wanted) {
      const quote = bySymbol.get(symbol);
      if (quote) tickerMap.set(symbol, { ...quote, exchange: "bitunix" });
      else errors.push(`${symbol}: No publication quote`);
    }
    for (const { candidate, hit } of offers) {
      const quote = bySymbol.get(candidate.symbol);
      if (!quote || !validLimitSide(candidate, quote.lastPrice)) continue;
      changed.push(candidate);
      const target = signalBucket(hit) === "demand" ? demand : supply;
      target.push({ ...hit, lastPrice: quote.lastPrice, change24h: quote.priceChangePercent, volume24h: quote.quoteVolume });
    }
  }
  marketComplete();

  const persistComplete = stage("persist");
  for (const { held, hit } of unresolved) {
    if (!await options.activeSetups?.archiveUnresolved?.(held, deadline)) {
      (signalBucket(hit) === "demand" ? demand : supply).push(hit);
    }
  }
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
    scanTimeframes: fourHour ? ["15m", "1H", "4H"] : ["15m", "1H"],
    errors,
  };
}

export interface TopSetup {
  hit: SdScanHit;
  rank: number;
}

export function validLimitSide(setup: Pick<ActiveSetup, "direction" | "entry" | "target1">, price: number): boolean {
  return Number.isFinite(price) && price > 0 && (setup.direction === "long"
    ? price > setup.entry && price < setup.target1
    : price < setup.entry && price > setup.target1);
}

export function rankTopSetups(result: SdScanResult, limit = 5): TopSetup[] {
  const ranked = [...result.demand, ...result.supply]
    .filter((hit) => entryDistancePercent(hit, result.market) !== null)
    .sort((a, b) => b.confidence - a.confidence
      || (b.publishedAt ?? 0) - (a.publishedAt ?? 0)
      || b.volume24h - a.volume24h);

  const symbols = new Set<string>();
  const unique = ranked
    .filter((hit) => {
      if (symbols.has(hit.symbol)) return false;
      symbols.add(hit.symbol);
      return true;
    });
  return unique.slice(0, limit).map((hit, index) => ({ hit, rank: index + 1 }));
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
