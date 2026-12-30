import { z } from "zod";
import { DEFAULT_WATCHLIST } from "@/config/default-watchlist";
import type { ActiveSetup, ActiveSetupPort } from "@/core/application/ports/active-setup-port";
import type { MarketDataPort } from "@/core/application/ports/market-data-port";
import type { SignalsSnapshot, SignalsSnapshotPort } from "@/core/application/ports/signals-snapshot-port";
import { sourcesForMarketData } from "@/core/application/market-data/source-selection";
import { ACTIVE_SETUP_STATUSES } from "@/core/domain/analysis/supply-demand";
import { setupSignature } from "@/core/domain/analysis/setup-signature";
import { MARKET_EXCHANGES } from "@/core/domain/market/exchange";
import { runSdScanCached, type SdScanHit, type SdScanResult } from "@/core/application/scanner/supply-demand-scan-service";
import { createScanCache } from "@/core/application/scanner/scan-cache";

const FRESH_MS = 60_000;
const MAX_AGE_MS = 60 * 60_000;
const FAILURE_BACKOFF_MS = 15_000;
const METADATA_READ_BUDGET_MS = 25_000;
const REFRESH_RESERVATION_MS = 120_000;
const exchange = z.enum(MARKET_EXCHANGES);

function publicationSources(marketData: MarketDataPort) {
  return sourcesForMarketData(marketData).filter((source) => !source.pinnedOnly).map((source) => source.exchange);
}
const finite = z.number().finite();
const price = finite.positive();
const hitSchema = z.object({
  sparkline24h: z.array(price).max(96).optional(),
  publishedAt: finite.positive().optional(),
  lastPrice: price.optional(), verificationPending: z.literal(true).optional(),
  exchange: exchange.nullable(),
  symbol: z.string(), base: z.string(), timeframe: z.enum(["15m", "1H", "4H"]),
  zoneType: z.enum(["demand", "supply"]), strength: z.string(),
  confidence: finite.min(0).max(100), direction: z.enum(["long", "short"]),
  entry: price, target1: price, target2: price, stopLoss: price,
  zoneBaseTime: finite.int().positive(), zoneTop: price, zoneBottom: price,
  change24h: finite, volume24h: finite.nonnegative(), zones: finite.int().nonnegative(),
  status: z.enum(ACTIVE_SETUP_STATUSES),
});
const snapshotSchema = z.object({
  version: z.literal(1), symbols: z.array(z.string()), sources: z.array(exchange.nullable()),
  result: z.object({
    demand: z.array(hitSchema), supply: z.array(hitSchema),
    market: z.array(z.object({
      exchange, symbol: z.string(), price, change24h: finite,
      volume24h: finite.nonnegative(), sparkline: z.array(price),
    })),
    demandTotal: finite.int().nonnegative(), supplyTotal: finite.int().nonnegative(),
    scanTimeframes: z.array(z.enum(["15m", "1H", "4H"])).optional(),
    scannedAt: z.iso.datetime(), errors: z.array(z.string().max(128)),
  }),
});

export interface PublishedBoardInput {
  marketData: MarketDataPort;
  symbols: string[];
  activeSetups: ActiveSetupPort;
  snapshots: SignalsSnapshotPort;
  force?: boolean;
  /** The platform must await this callback after sending the response. */
  scheduleAfter?: (work: () => Promise<void>) => void;
}

export interface PublishedBoard {
  result: SdScanResult;
  stale: boolean;
  refreshing: boolean;
  /** Present on refresh attempts; false never claims the durable board was published. */
  snapshotPublished?: boolean;
}

function sameList(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function parseSignalsSnapshot(
  value: unknown,
  marketData: MarketDataPort,
  options: { allowPreviousSources?: boolean } = {},
): SignalsSnapshot | undefined {
  const parsed = snapshotSchema.safeParse(value);
  if (!parsed.success) return;
  const snapshot = parsed.data;
  const availableExchanges = new Set(sourcesForMarketData(marketData).map((source) => source.exchange));
  const matchesWatchlist = sameList(snapshot.symbols, DEFAULT_WATCHLIST);
  if ((!matchesWatchlist && (!options.allowPreviousSources ||
    !DEFAULT_WATCHLIST.every((symbol) => snapshot.symbols.includes(symbol)))) || (
    !sameList(snapshot.sources, publicationSources(marketData))
    && (!options.allowPreviousSources || snapshot.sources.length === 0
      || snapshot.sources.some((source) => !availableExchanges.has(source)))
  )) return;
  const market = new Map(snapshot.result.market.map((row) => [row.symbol, row]));
  const hits = [...snapshot.result.demand, ...snapshot.result.supply];
  const expected = new Set(snapshot.symbols);
  const failed = new Set(snapshot.result.errors.map((error) => error.split(":", 1)[0]));
  // A known unavailable window must not suppress healthy pairs. Unknown
  // omissions, unexplained source changes and broad outages fail closed.
  if (failed.size > expected.size * 0.1 || [...failed].some((symbol) => !expected.has(symbol))
    || snapshot.result.market.length !== market.size || expected.size !== snapshot.symbols.length
    || snapshot.symbols.some((symbol) => !market.has(symbol) && !failed.has(symbol))
    || snapshot.result.market.some((row) => !expected.has(row.symbol) || !availableExchanges.has(row.exchange))
    || new Set(hits.map((hit) => `${hit.symbol}|${hit.timeframe}`)).size !== hits.length
    || hits.some((hit) => {
      if (!expected.has(hit.symbol)) return true;
      if (hit.exchange === null) return !hit.verificationPending;
      if (!availableExchanges.has(hit.exchange)) return true;
      const row = market.get(hit.symbol);
      if (!row) return !failed.has(hit.symbol) || !hit.verificationPending;
      if (row.exchange === hit.exchange) return false;
      // The market summary prefers the current source. Only independently
      // priced, pinned publications may carry a different exchange.
      return !hit.verificationPending && !(hit.lastPrice && !snapshot.sources.includes(hit.exchange));
    })
    || snapshot.result.demand.some((hit) => hit.direction !== "long" || hit.zoneType !== "demand")
    || snapshot.result.supply.some((hit) => hit.direction !== "short" || hit.zoneType !== "supply")
    || snapshot.result.demandTotal !== snapshot.result.demand.length
    || snapshot.result.supplyTotal !== snapshot.result.supply.length) return;
  return snapshot;
}

/** A cached row cannot resurrect an archived, finished, replaced or replanned zone. */
function currentBoard(result: SdScanResult, active: ActiveSetup[]): SdScanResult {
  const current = new Map(active.map((setup) => [setupSignature(setup), setup]));
  const filter = (hits: SdScanHit[]) => hits.flatMap((hit) => {
    const setup = current.get(setupSignature(hit));
    if (!setup || !ACTIVE_SETUP_STATUSES.includes(setup.status as (typeof ACTIVE_SETUP_STATUSES)[number])
      || setup.exchange !== hit.exchange
      || (["entry", "target1", "target2", "stopLoss", "zoneTop", "zoneBottom", "confidence"] as const)
        .some((field) => setup[field] !== hit[field])) return [];
    return [{ ...hit, status: setup.status, ...(setup.publishedAt === undefined ? {} : { publishedAt: setup.publishedAt }) }];
  });
  const demand = filter(result.demand);
  const supply = filter(result.supply);
  return { ...result, demand, supply, demandTotal: demand.length, supplyTotal: supply.length };
}

type Scan = typeof runSdScanCached;
interface Identity {
  marketData: MarketDataPort;
  activeSetups: ActiveSetupPort;
  snapshots: SignalsSnapshotPort;
}
const sameIdentity = (a: Identity, b: Identity) => a.marketData === b.marketData
  && a.activeSetups === b.activeSetups && a.snapshots === b.snapshots;

/** A completed board survives process restarts; access filtering stays at the request boundary. */
export function createPublishedBoardReader(options: { scan?: Scan; now?: () => number } = {}) {
  const scan = options.scan ?? runSdScanCached;
  const now = options.now ?? Date.now;
  const customCache = createScanCache<SdScanResult>(FRESH_MS);
  let latest: { identity: Identity; snapshot: SignalsSnapshot } | undefined;
  let retryAfter = 0;
  let pending: { identity: Identity; completion: Promise<SdScanResult | undefined>; run: () => Promise<void>;
    reservedAt: number; error?: unknown; busy?: boolean; incomplete?: boolean; published?: boolean } | undefined;

  const coordinatedScan = async (input: PublishedBoardInput, force = true) => {
    const unsupported = await input.marketData.prepareSignals?.(input.symbols);
    const work = (activeSetups: ActiveSetupPort) => scan(input.marketData, input.symbols, force, { activeSetups, unsupported });
    const coordinated = input.snapshots.coordinateRefresh
      ? input.snapshots.coordinateRefresh(work)
      : { acquired: true as const, value: await work(input.activeSetups) };
    const completed = await coordinated;
    if (!completed.acquired) return completed;
    // Capture replay may finish a row between the initial read and the guarded scan write.
    const current = await input.activeSetups.loadActive(input.symbols, AbortSignal.timeout(METADATA_READ_BUDGET_MS));
    return { acquired: true as const, value: currentBoard(completed.value, current) };
  };

  function expireReservation(input: PublishedBoardInput) {
    if (pending && sameIdentity(pending.identity, input)
      && input.snapshots.coordinateRefresh && now() - pending.reservedAt >= REFRESH_RESERVATION_MS) {
      // Retire only the local reservation. Replacement work must acquire the native
      // transaction fence; the old job still drains and cannot clear its successor.
      console.warn("[signals.snapshot]", { operation: "reservation", status: "expired" });
      pending = undefined;
    }
  }

  function reserve(input: PublishedBoardInput) {
    expireReservation(input);
    if (pending && sameIdentity(pending.identity, input)) return pending;
    let finish!: (result: SdScanResult | undefined) => void;
    const job = {
      identity: input,
      reservedAt: now(),
      completion: new Promise<SdScanResult | undefined>((resolve) => { finish = resolve; }),
      error: undefined as unknown,
      busy: false,
      incomplete: false,
      published: false,
      run: async () => {},
    };
    let started = false;
    job.run = async () => {
      if (started) { await job.completion; return; }
      started = true;
      let result: SdScanResult | undefined;
      try {
        // A failed/partial completed memory scan must not be reused as a refresh.
        const coordinated = await coordinatedScan(input);
        if (!coordinated.acquired) {
          job.busy = true;
          retryAfter = now() + FAILURE_BACKOFF_MS;
          return;
        }
        result = coordinated.value;
        const snapshot = parseSignalsSnapshot({
          version: 1, symbols: [...input.symbols],
          sources: publicationSources(input.marketData), result,
        }, input.marketData);
        if (snapshot) {
          if (!latest || !sameIdentity(latest.identity, input) || !parseSignalsSnapshot(latest.snapshot, input.marketData)
            || latest.snapshot.result.scannedAt < snapshot.result.scannedAt) latest = { identity: input, snapshot };
          retryAfter = snapshot.result.errors.length ? now() + FAILURE_BACKOFF_MS : 0;
          try { await input.snapshots.save(snapshot); job.published = true; }
          catch { console.warn("[signals.snapshot]", { operation: "save", status: "failed" }); }
        } else {
          result = undefined;
          job.incomplete = true;
          job.error = new Error("Signals refresh incomplete");
          retryAfter = now() + FAILURE_BACKOFF_MS;
          console.warn("[signals.snapshot]", { operation: "refresh", status: "incomplete" });
        }
      } catch (error) {
        job.error = error;
        retryAfter = now() + FAILURE_BACKOFF_MS;
        console.warn("[signals.snapshot]", { operation: "refresh", status: "failed" });
      } finally {
        if (pending === job) pending = undefined;
        finish(result);
      }
    };
    pending = job;
    return job;
  }

  async function refresh(input: PublishedBoardInput): Promise<PublishedBoard> {
    const job = reserve(input);
    await job.run();
    const result = await job.completion;
    if (!result) {
      if (job.busy || job.incomplete) {
        const available = await loadBoard(input);
        if (available) return { ...available, stale: available.stale || !!job.incomplete,
          refreshing: !!job.busy, snapshotPublished: false };
      }
      throw job.error ?? new Error("Signals refresh already in progress; retry shortly");
    }
    return { result, stale: result.errors.length > 0, refreshing: false, snapshotPublished: job.published };
  }

  async function loadBoard(input: PublishedBoardInput): Promise<PublishedBoard | undefined> {
    // Leave room for one native 10s connection failure, bounded backoff and a fresh connection.
    const signal = AbortSignal.timeout(METADATA_READ_BUDGET_MS);
    const memory = latest && sameIdentity(latest.identity, input) ? latest : undefined;
    const usable = (value: unknown): SignalsSnapshot | undefined => {
      const parsed = parseSignalsSnapshot(value, input.marketData, { allowPreviousSources: true });
      const age = parsed ? now() - Date.parse(parsed.result.scannedAt) : Infinity;
      return parsed && age >= 0 && age <= MAX_AGE_MS ? parsed : undefined;
    };
    const local = usable(memory?.snapshot);
    const [stored, active] = await Promise.all([
      local && sameList(local.symbols, input.symbols) && sameList(local.sources, publicationSources(input.marketData)) && now() - Date.parse(local.result.scannedAt) < FRESH_MS
        ? Promise.resolve(undefined)
        : input.snapshots.load(signal).catch(() => undefined),
      input.activeSetups.loadActive(input.symbols, signal),
    ]);
    const current = latest && sameIdentity(latest.identity, input) ? latest : undefined;
    const snapshot = [stored, memory?.snapshot, current?.snapshot]
      .map(usable)
      .filter((candidate): candidate is SignalsSnapshot => candidate !== undefined)
      .sort((a, b) =>
        Number(sameList(b.sources, publicationSources(input.marketData))) -
        Number(sameList(a.sources, publicationSources(input.marketData))) ||
        Date.parse(b.result.scannedAt) - Date.parse(a.result.scannedAt),
      )[0];
    if (!snapshot) {
      // A clock rollback must not keep a future-dated memory board ahead of every new scan.
      if (current && latest === current) latest = undefined;
      return;
    }
    latest = { identity: input, snapshot };
    const age = now() - Date.parse(snapshot.result.scannedAt);
    const stale = age >= FRESH_MS || snapshot.result.errors.length > 0 || !sameList(snapshot.sources, publicationSources(input.marketData)) || !sameList(snapshot.symbols, input.symbols);
    const filtered = currentBoard(snapshot.result, active);
    if (!sameList(snapshot.symbols, input.symbols)) {
      const tracked = new Set(input.symbols);
      filtered.market = filtered.market.filter(({ symbol }) => tracked.has(symbol));
    }
    const missing = filtered.demandTotal + filtered.supplyTotal !== snapshot.result.demandTotal + snapshot.result.supplyTotal;
    return { result: filtered, stale: stale || missing, refreshing: false };
  }

  async function read(input: PublishedBoardInput): Promise<PublishedBoard> {
    if (!sameList(input.symbols, DEFAULT_WATCHLIST)) {
      // Cache only after the fenced transaction commits; each transaction has a new store identity.
      const result = await customCache(input.marketData, input.symbols, input.force ?? false, input.activeSetups, async () => {
        const coordinated = await coordinatedScan(input, input.force ?? false);
        if (!coordinated.acquired) throw new Error("Signals refresh already in progress; retry shortly");
        return coordinated.value;
      });
      const current = await input.activeSetups.loadActive(input.symbols, AbortSignal.timeout(METADATA_READ_BUDGET_MS));
      return { result: currentBoard(result, current), stale: result.errors.length > 0, refreshing: false };
    }
    // There is no usable board yet: keep the first scan's existing bounded deadline.
    expireReservation(input);
    if (input.force && !input.scheduleAfter) return refresh(input);
    const board = await loadBoard(input);
    if (!board && !input.scheduleAfter) return refresh(input);
    if (!board) {
      if (now() >= retryAfter && (!pending || !sameIdentity(pending.identity, input))) {
        const job = reserve(input);
        try { input.scheduleAfter?.(job.run); }
        catch (error) { if (pending === job) pending = undefined; throw error; }
      }
      // Cold requests must not wait for a full scan beyond the hosting gateway deadline.
      throw new Error("Signals refresh already in progress; retry shortly");
    }
    if (input.scheduleAfter && (board.stale || input.force) && now() >= retryAfter) {
      if (!pending || !sameIdentity(pending.identity, input)) {
        const job = reserve(input);
        try { input.scheduleAfter(job.run); }
        catch (error) { if (pending === job) pending = undefined; throw error; }
      }
    }
    return { ...board, refreshing: !!pending && sameIdentity(pending.identity, input) };
  }

  return { read, refresh };
}

const publishedBoard = createPublishedBoardReader();
export const readPublishedBoard = publishedBoard.read;
export const refreshPublishedBoard = publishedBoard.refresh;
