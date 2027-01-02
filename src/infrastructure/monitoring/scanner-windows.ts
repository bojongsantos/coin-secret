import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
import { DEFAULT_WATCHLIST } from "@/config/default-watchlist";
import { ZONE_SCAN_WINDOW } from "@/core/domain/analysis/supply-demand";
import { TIMEFRAME_SECONDS, TIMEFRAMES } from "@/core/domain/market/timeframe";
import type { Timeframe } from "@/core/domain/models";
import { closedBitunixWindow, contractSymbol, seedBitunixWindow } from "@/infrastructure/market-data/bitunix-client";

const compress = promisify(gzip);
const decompress = promisify(gunzip);

// Hosting can recycle an idle process, losing 1,080 pages of closed bars.
// These files are an optional warm start, never a signal or a live quote.
export function createScannerWindows(directory: string, symbols = DEFAULT_WATCHLIST) {
  const saved = new Map<Timeframe, number>();
  const path = (tf: Timeframe) => join(directory, `bitunix-last-v1-${tf}.json.gz`);
  const boundary = (tf: Timeframe) => Math.floor(Date.now() / 1000 / TIMEFRAME_SECONDS[tf]) * TIMEFRAME_SECONDS[tf];

  async function restore() {
    for (const tf of TIMEFRAMES) {
      try {
        const bytes = await decompress(await readFile(path(tf)), { maxOutputLength: 16 * 1024 * 1024 });
        const { timeframe, end, windows } = JSON.parse(bytes.toString());
        if (timeframe !== tf || !Number.isSafeInteger(end) || end > boundary(tf)
          || boundary(tf) - end > 3600 || !Array.isArray(windows) || windows.length !== symbols.length) continue;
        let restored = 0;
        symbols.forEach((symbol, i) => {
          const item = windows[i];
          if (item?.contract === contractSymbol(symbol) && Array.isArray(item.bars)
            && item.bars.length === ZONE_SCAN_WINDOW && seedBitunixWindow(symbol, tf, end, item.bars)) restored++;
        });
        if (restored === symbols.length) saved.set(tf, end);
        console.info("[signals.windows]", { timeframe: tf, restored });
      } catch { /* First boot or unreadable data. Normal preparation fetches every missing window. */ }
    }
  }

  async function save() {
    for (const tf of TIMEFRAMES) {
      const end = boundary(tf);
      if (saved.get(tf) === end) continue;
      const windows = symbols.map(symbol => ({
        contract: contractSymbol(symbol), bars: closedBitunixWindow(symbol, tf, ZONE_SCAN_WINDOW, end),
      }));
      if (windows.filter(item => item.bars).length < symbols.length * 0.9) continue;
      const file = path(tf);
      const temp = file + "." + process.pid + ".tmp";
      try {
        const data = await compress(JSON.stringify({ timeframe: tf, end, windows }), { level: 1 });
        await mkdir(directory, { recursive: true });
        await writeFile(temp, data, { mode: 0o600 });
        await rename(temp, file);
        saved.set(tf, end);
      } catch {
        await unlink(temp).catch(() => {});
        console.warn("[signals.windows]", { timeframe: tf, status: "checkpoint unavailable" });
      }
    }
  }
  return { restore, save };
}
