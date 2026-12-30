import "server-only";

import { DEFAULT_WATCHLIST } from "@/config/default-watchlist";
import { refreshPublishedBoard } from "@/core/application/scanner/published-board-service";
import { publishedBaseIndex, publishedScanLimit } from "@/core/domain/analysis/supply-demand";
import { verifiedHistory } from "@/core/application/market-data/verified-history";
import { fetchPublishedCandles, pinnedMarketData } from "@/core/application/market-data/source-selection";
import { isTerminalSetupStatus, traceSetupLifecycle } from "@/core/domain/analysis/setup-lifecycle";
import { isMarketExchange, MARKET_EXCHANGES } from "@/core/domain/market/exchange";
import type { Candle, SetupDirection, Timeframe } from "@/core/domain/models";
import { isFilledStatus } from "@/core/domain/promo/capture-trigger";
import { proofWindow, type ProofInput } from "@/core/domain/promo/proof-image";
import { prisma } from "@/infrastructure/database/prisma";
import { activeSetupStore } from "@/infrastructure/persistence/active-setup-store";
import { signalsSnapshotStore } from "@/infrastructure/persistence/signals-snapshot-store";
import { marketData, marketDataSources } from "@/infrastructure/market-data/market-data-provider";
import { readSignalsPublication, type SignalsPublication } from "@/infrastructure/monitoring/signals-publication";

export interface SetupCaptureReport {
  scanned: number;
  tracked: number;
  entrySnapshots: number;
  resultSnapshots: number;
  skippedSymbols: string[];
  publication: SignalsPublication | null;
}


/** Ceiling on candle fetches per run, so one sweep cannot fan out unbounded. */
const MAX_CAPTURES_PER_RUN = 8;


/**
 * How many pending setups get their outcome checked per sweep.
 *
 * Higher than the entry ceiling because a check is one klines call and most of
 * them resolve to "not yet". The queue is drained oldest-check-first, so this
 * is a rate, not a cap on how many setups can ever be resolved.
 */
const MAX_RESULT_CHECKS_PER_RUN = 24;
const CAPTURE_RECHECK_MS = 5 * 60_000;

function eligibleCheck(now: Date) {
  return [
    { resultCheckedAt: null },
    { resultCheckedAt: { lte: new Date(now.getTime() - CAPTURE_RECHECK_MS) } },
  ];
}

/**
 * History fetched when composing a proof.
 *
 * Wide enough to hold a trade that ran for days along with its lead-in; the
 * window actually drawn is chosen from it by `proofWindow`.
 */
const PROOF_HISTORY_BARS = 1000;

/**
 * What an entry snapshot records.
 *
 * No candles: the picture is composed from the result payload, which holds one
 * window for both halves. This row exists to prove the setup was published
 * while it was still waiting, which is the claim the archive rests on and the
 * one no later observation can recover.
 */
interface EntryRecord {
  symbol: string;
  timeframe: string;
  direction: SetupDirection;
  entry: number;
  target1: number;
  target2: number;
  stopLoss: number;
  filledTime: number;
  filledPrice: number;
}

/**
 * Watches the scanner's setups and photographs the two moments worth keeping.
 *
 * Runs on the same schedule as the alert sweep. Status is derived fresh on
 * every scan, so the only way to notice a *change* is to remember what it was
 * last time — which is what the tracking rows are for.
 *
 * The result half is resolved from candles rather than from the scanner. A
 * setup that has reached its second target is no longer active, so the scanner
 * stops reporting it entirely; waiting for it to say "Target 2 reached" would
 * mean waiting forever.
 */
/**
 * Keeps the result archive fed.
 *
 * Asks two questions of the database, both about state rather than about a
 * moment that may already have passed:
 *
 *   1. Which published setups have filled but have no entry photograph yet?
 *   2. Which of those have since reached their second target?
 *
 * Nothing here depends on the sweep running at any particular rate, or on it
 * being the only writer of a setup's status. Both assumptions were quietly
 * false and the archive recorded nothing for a day while reporting success on
 * every run.
 */
export async function runSetupCapture(): Promise<SetupCaptureReport> {
  if (process.env.COINSECRET_MIGRATION_PAUSED === "1") throw new Error("Setup capture paused for database migration");
  const report: SetupCaptureReport = {
    scanned: 0,
    tracked: 0,
    entrySnapshots: 0,
    resultSnapshots: 0,
    skippedSymbols: [],
    publication: null,
  };

  // The existing sweep also warms the durable board, using this same status scan.
  const board = await refreshPublishedBoard({
    marketData, symbols: DEFAULT_WATCHLIST, activeSetups: activeSetupStore, snapshots: signalsSnapshotStore,
  });
  if (board.refreshing) {
    report.publication = { ...await readSignalsPublication(), status: "in-progress", verified: false };
    return report;
  }
  const scan = board.result;
  report.scanned = scan.demand.length + scan.supply.length;
  report.tracked = report.scanned;
  report.skippedSymbols = scan.errors.map((entry) => entry.split(":")[0]);

  const now = new Date();
  report.entrySnapshots = await captureEntries(now, report);
  report.resultSnapshots = await resolveResults(now);
  report.publication = await readSignalsPublication(scan.scannedAt);
  if (board.snapshotPublished !== true || scan.errors.length > 0) report.publication.verified = false;
  return report;
}

/**
 * Candidates examined per sweep.
 *
 * Higher than the photograph ceiling because most candidates resolve to "not
 * filled" or "lost" and cost one klines call to find out. Drained
 * oldest-checked-first, so the queue rotates rather than starving its tail.
 */
const MAX_ENTRY_CANDIDATES = 24;

/**
 * Photographs setups that filled after we published them.
 *
 * Reads the market rather than the stored status. The status column is only
 * refreshed for the one row per symbol the live scan considers current, so a
 * setup that stopped being the current one keeps whatever status it had when
 * it was dropped, forever. Trusting that column meant the archive waited on a
 * transition the database was never going to record: seventeen setups had
 * filled, fourteen of them had run all the way to target two, and every sweep
 * reported nothing to do.
 *
 * The candles decide, and the row is corrected on the way past.
 */
async function captureEntries(now: Date, report: SetupCaptureReport): Promise<number> {
  const candidates = await prisma.trackedSetup.findMany({
    where: {
      archivedAt: null,
      exchange: { in: [...MARKET_EXCHANGES] },
      firstStatus: "Limit Order",
      // Lost or missed plans never earn entry proof. Keep target-two winners
      // eligible so a delayed sweep can still recover their missing entry.
      status: { notIn: ["Invalidated (SL hit)", "Missed"] },
      snapshots: { none: { kind: "ENTRY" } },
      OR: eligibleCheck(now),
    },
    orderBy: [{ resultCheckedAt: "asc" }, { id: "asc" }],
    take: MAX_ENTRY_CANDIDATES,
  });
  if (candidates.length === 0) return 0;

  let captured = 0;
  for (const setup of candidates) {
    if (setup.archivedAt || !isMarketExchange(setup.exchange)) continue;
    if (captured >= MAX_CAPTURES_PER_RUN) break;
    const observed = { id: setup.id, archivedAt: null, status: setup.status };

    // Deep enough to hold the bar the zone formed on, however long ago the
    // setup was published. Three hundred bars covered three days of the
    // fifteen-minute chart, and a setup older than that was replayed from the
    // middle of its own trade — a wrong status written straight to the row.
    const history = await fetchPublishedCandles(marketDataSources, setup.exchange, {
        symbol: setup.symbol,
        timeframe: setup.timeframe as Timeframe,
        limit: publishedScanLimit(setup.zoneBaseTime, setup.timeframe as Timeframe),
      }, setup.zoneBaseTime)
      .then((bars) => setup.exchange === "bitunix" ? verifiedHistory(pinnedMarketData(marketDataSources, "bitunix"), bars, {
        ...setup, direction: setup.direction as SetupDirection, timeframe: setup.timeframe as Timeframe,
        publishedAt: setup.firstSeenAt.getTime() / 1000,
      }) : bars)
      .catch(() => [] as Candle[]);
    if (history.length === 0) {
      if (!report.skippedSymbols.includes(setup.symbol)) report.skippedSymbols.push(setup.symbol);
      // A failed read changes neither the trade status nor the archive. It
      // still advances the queue and waits before retrying the same record.
      await prisma.trackedSetup.updateMany({ where: observed, data: { resultCheckedAt: now } });
      continue;
    }

    const baseIndex = publishedBaseIndex(history, setup.zoneBaseTime);
    if (baseIndex < 0) {
      // Older than the deepest window one request returns. Nothing can be said
      // about it; the row is stamped so the queue rotates past it.
      await prisma.trackedSetup.updateMany({
        where: observed,
        data: { resultCheckedAt: now },
      });
      continue;
    }

    const life = traceSetupLifecycle(
      history,
      {
        direction: setup.direction as SetupDirection,
        entry: setup.entry,
        stopLoss: setup.stopLoss,
        target1: setup.target1,
        target2: setup.target2,
      },
      baseIndex,
      history[history.length - 1].close,
      setup.firstSeenAt.getTime() / 1000,
    );

    // Marked as looked at whatever the answer, so the queue moves on.
    const matched = await prisma.trackedSetup.updateMany({
      where: observed,
      data: { status: isTerminalSetupStatus(setup.status) ? setup.status : life.status, resultCheckedAt: now },
    });
    if (matched.count !== 1 || isTerminalSetupStatus(setup.status) && setup.status !== life.status) continue;

    // Never filled, or filled and lost. Neither earns a place in the archive.
    if (life.filledIndex === null) continue;
    if (!isFilledStatus(life.status)) continue;

    // Cut at the bar the entry actually filled, not at the bar this sweep
    // happened to run on. Scheduled runs drift by hours, and a "before"
    // picture showing price already halfway to target is not one.
    const candles = history.slice(0, life.filledIndex + 1);
    if (candles.length < 2) continue;

    const filled = candles[candles.length - 1];
    const payload: EntryRecord = {
      symbol: setup.symbol,
      timeframe: setup.timeframe,
      direction: setup.direction as SetupDirection,
      entry: setup.entry,
      target1: setup.target1,
      target2: setup.target2,
      stopLoss: setup.stopLoss,
      filledTime: filled.time,
      filledPrice: setup.entry,
    };

    const saved = await prisma.$transaction(async (tx) => {
      const guarded = await tx.trackedSetup.updateMany({
        where: { id: setup.id, archivedAt: null, status: life.status, snapshots: { none: { kind: "ENTRY" } } },
        data: { resultCheckedAt: null },
      });
      if (guarded.count !== 1) return false;
      await tx.setupSnapshot.upsert({
        where: { setupId_kind: { setupId: setup.id, kind: "ENTRY" } },
        create: {
          setupId: setup.id,
          kind: "ENTRY",
          status: "Filled",
          price: payload.filledPrice,
          payload: JSON.parse(JSON.stringify(payload)),
        },
        update: {},
      });
      return true;
    });
    if (saved) captured++;
  }
  return captured;
}

/**
 * Photographs setups whose second target has since been reached.
 *
 * Only setups that already have an entry snapshot are considered: a result
 * without its before-picture would be a claim with nothing behind it.
 *
 * The queue is drained oldest-check-first. Ordering by `updatedAt` put the
 * most recently *seen* setups at the front — precisely the ones still live in
 * the scan and therefore least likely to be finished — while a setup that had
 * dropped off the board, which is what reaching a target does, sank behind
 * them and was never looked at again.
 */
async function resolveResults(now: Date): Promise<number> {
  const pending = await prisma.trackedSetup.findMany({
    where: {
      archivedAt: null,
      exchange: { in: [...MARKET_EXCHANGES] },
      resultAt: null,
      // Only the losing outcomes are excluded. A setup the live scan has
      // already marked "Target 2 reached" still owes the archive its result
      // photograph, and filtering on "not terminal" skipped exactly those.
      status: { notIn: ["Invalidated (SL hit)", "Missed"] },
      snapshots: { some: { kind: "ENTRY" } },
      OR: eligibleCheck(now),
    },
    // Nulls first: a setup never checked before takes priority over one
    // checked an hour ago.
    orderBy: [{ resultCheckedAt: "asc" }, { id: "asc" }],
    take: MAX_RESULT_CHECKS_PER_RUN,
  });
  if (pending.length === 0) return 0;

  let captured = 0;
  for (const setup of pending) {
    if (setup.archivedAt || !isMarketExchange(setup.exchange)) continue;
    const observed = { id: setup.id, archivedAt: null, status: setup.status, resultAt: null };
    // Enough history to hold the zone, the fill and the target in one window.
    const history = await fetchPublishedCandles(marketDataSources, setup.exchange,
      { symbol: setup.symbol, timeframe: setup.timeframe as Timeframe, limit: PROOF_HISTORY_BARS }, setup.zoneBaseTime)
      .then((bars) => setup.exchange === "bitunix" ? verifiedHistory(pinnedMarketData(marketDataSources, "bitunix"), bars, {
        ...setup, direction: setup.direction as SetupDirection, timeframe: setup.timeframe as Timeframe,
        publishedAt: setup.firstSeenAt.getTime() / 1000,
      }) : bars)
      .catch(() => [] as Candle[]);
    if (history.length === 0) {
      await prisma.trackedSetup.updateMany({ where: observed, data: { resultCheckedAt: now } });
      continue;
    }

    const plan = {
      direction: setup.direction as SetupDirection,
      entry: setup.entry,
      stopLoss: setup.stopLoss,
      target1: setup.target1,
      target2: setup.target2,
    };
    const baseIndex = publishedBaseIndex(history, setup.zoneBaseTime);
    if (baseIndex < 0) {
      await prisma.trackedSetup.updateMany({
        where: observed,
        data: { resultCheckedAt: now },
      });
      continue;
    }

    const life = traceSetupLifecycle(history, plan, baseIndex, history[history.length - 1].close, setup.firstSeenAt.getTime() / 1000);

    // Not finished, or finished the wrong way. Either way there is no proof to
    // publish; the stop is what the loop below records so the sweep moves on.
    if (life.filledIndex === null || life.target2Index === null || life.stopIndex !== null) {
      await prisma.trackedSetup.updateMany({
        where: observed,
        data: {
          status: isTerminalSetupStatus(setup.status) ? setup.status : life.status,
          resultCheckedAt: now,
        },
      });
      continue;
    }

    const payload = proofPayload(setup, history, life.filledIndex, life.target2Index);

    const saved = await prisma.$transaction(async (tx) => {
      const guarded = await tx.trackedSetup.updateMany({
        where: observed,
        data: {
          status: "Target 2 reached",
          resultAt: new Date(history[life.target2Index!].time * 1000),
          resultCheckedAt: now,
        },
      });
      if (guarded.count !== 1) return false;
      await tx.setupSnapshot.upsert({
        where: { setupId_kind: { setupId: setup.id, kind: "RESULT" } },
        create: {
          setupId: setup.id,
          kind: "RESULT",
          status: "Target 2 reached",
          price: payload.targetReachedPrice,
          payload: JSON.parse(JSON.stringify(payload)),
        },
        // Rewritten on purpose: the picture is rendered from this, and an
        // older shape would keep the archive on the previous design forever.
        update: { payload: JSON.parse(JSON.stringify(payload)), price: payload.targetReachedPrice },
      });
      return true;
    });
    if (saved) captured++;
  }
  return captured;
}

/**
 * Everything the proof image needs, measured once and stored.
 *
 * Both halves of the picture read this one window, which is what lets them
 * share a time axis and a price scale.
 */
export function proofPayload(
  setup: {
    symbol: string;
    timeframe: string;
    direction: string;
    entry: number;
    target1: number;
    target2: number;
    stopLoss: number;
    confidence: number;
    riskReward: number;
    zoneTop: number;
    zoneBottom: number;
  },
  history: Candle[],
  filledIndex: number,
  targetIndex: number,
): ProofInput {
  const window = proofWindow(history.length, filledIndex, targetIndex);
  return {
    symbol: setup.symbol,
    timeframe: setup.timeframe,
    direction: setup.direction as "long" | "short",
    entry: setup.entry,
    target1: setup.target1,
    target2: setup.target2,
    stopLoss: setup.stopLoss,
    confidence: setup.confidence,
    riskReward: setup.riskReward,
    zoneTop: setup.zoneTop,
    zoneBottom: setup.zoneBottom,
    candles: history.slice(window.from, window.to),
    entryFilledTime: history[filledIndex].time,
    entryFilledPrice: setup.entry,
    targetReachedTime: history[targetIndex].time,
    // The level the plan promised, which is what price reached.
    targetReachedPrice: setup.target2,
  };
}
