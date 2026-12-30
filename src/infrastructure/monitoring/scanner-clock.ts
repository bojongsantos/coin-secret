import "server-only";
import { DEFAULT_WATCHLIST } from "@/config/default-watchlist";
import { refreshPublishedBoard } from "@/core/application/scanner/published-board-service";
import { quoteMonitor, watchBitunixTrades } from "@/infrastructure/market-data/bitunix-monitor";
import { marketData } from "@/infrastructure/market-data/market-data-provider";
import { activeSetupStore } from "@/infrastructure/persistence/active-setup-store";
import { signalsSnapshotStore } from "@/infrastructure/persistence/signals-snapshot-store";

const shared = globalThis as typeof globalThis & { coinSecretScanning?: boolean };

/** One loop per live Node process. The database transaction still fences cron,
 * manual refreshes and other workers. A slow sweep skips elapsed ticks. */
export function startScanner() {
  if (shared.coinSecretScanning) return;
  shared.coinSecretScanning = true;
  watchBitunixTrades();
  async function tick() {
    const started = Date.now();
    try {
      if (process.env.COINSECRET_MIGRATION_PAUSED === "1" || process.env.SIGNALS_AUTO_REFRESH === "0") return;
      const board = await refreshPublishedBoard({
        marketData, symbols: DEFAULT_WATCHLIST, activeSetups: activeSetupStore, snapshots: signalsSnapshotStore,
      });
      quoteMonitor.remember(board.result);
      const hits = [...board.result.demand, ...board.result.supply];
      console.info("[signals.clock]", {
        published: board.snapshotPublished, elapsedMs: Date.now() - started,
        coverage: board.result.market.length, errors: board.result.errors.length,
        pending: hits.filter(hit => hit.verificationPending).length, tracked: hits.length,
      });
    } catch {
      console.warn("[signals.clock]", { status: "failed", elapsedMs: Date.now() - started });
    } finally {
      // Start five seconds after each UTC minute boundary so the venue can close its candles.
      const delay = 60_000 - ((Date.now() - 5_000) % 60_000);
      setTimeout(tick, delay).unref();
    }
  }
  setTimeout(tick, 5_000).unref();
}
