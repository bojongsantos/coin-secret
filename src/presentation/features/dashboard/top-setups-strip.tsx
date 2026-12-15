"use client";

import { CandlestickChart, Loader2 } from "lucide-react";
import type { TopSetup } from "@/core/application/scanner/supply-demand-scan-service";
import type { Timeframe } from "@/core/domain/models";
import { setupSignature } from "@/core/domain/analysis/setup-signature";
import { useT } from "@/presentation/hooks/use-translate";
import { CoinIcon } from "@/presentation/ui/coin-icon";
import { formatPrice, priceDecimals } from "@/shared/lib/format";
import { DataStatus } from "@/presentation/ui/data-status";

/**
 * The day's best setups, as a row of chips.
 *
 * Scrolls sideways rather than wrapping: the ranking is the point, and a grid
 * that reflows puts the fourth-best under the first where it reads as a new
 * group rather than as fourth.
 */
export function TopSetupsStrip({
  setups,
  loading,
  activeSymbol,
  onSelect,
  error,
  stale,
  lastUpdated,
  onRetry,
}: {
  setups: TopSetup[];
  loading: boolean;
  error?: string | null;
  stale?: boolean;
  lastUpdated?: string | null;
  onRetry?: () => void;
  activeSymbol: string | null;
  onSelect: (symbol: string, timeframe: Timeframe, signature: string) => void;
}) {
  const { t } = useT();

  return (
    <section>
      <h2 className="flex items-center gap-2.5 text-[22px] font-bold tracking-tight sm:text-[24px]">
        <CandlestickChart className="size-6 text-accent-blue" />
        {t("dashboard.topSetups")}
      </h2>

      <DataStatus error={error} stale={stale} lastUpdated={lastUpdated} loading={loading} onRetry={onRetry} />
      {setups.some(({ hit }) => hit.exchange === null) && <p className="mt-2 text-[11px] text-warning">{t("chart.legacySetups")}</p>}

      {loading && setups.length === 0 ? (
        <div className="mt-5 flex h-20 items-center justify-center text-muted-2">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : error && setups.length === 0 ? (
        <p className="mt-5 py-6 text-center text-[12px] text-muted-2">{t("data.unavailable")}</p>
      ) : setups.length === 0 ? (
        <p className="mt-5 py-6 text-center text-[12px] text-muted-2">{t("dashboard.noSetups")}</p>
      ) : (
        <div className="cs-top-setups-viewport mt-3 w-full overflow-hidden py-2" aria-label={t("dashboard.topSetups")}>
          <div
            className="cs-top-setups-track flex w-max gap-3 pr-3"
            style={{ animationDuration: `${Math.max(28, setups.length * 4)}s` }}
          >
          {Array.from({ length: 5 }, () => setups).flat().map((entry, index) => {
            const hit = entry.hit;
            const up = hit.direction === "long";
            const active = hit.symbol === activeSymbol;
            return (
              <button
                key={`${hit.symbol}-${hit.timeframe}-${index}`}
                type="button"
                title={hit.exchange === null ? t("chart.sourceUnverified") : undefined}
                onClick={() => onSelect(hit.symbol, hit.timeframe, setupSignature(hit))}
                aria-hidden={index >= setups.length}
                tabIndex={index >= setups.length ? -1 : 0}
                className={`group flex w-[208px] shrink-0 items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow] duration-200 hover:shadow-lg hover:shadow-black/20 focus-visible:shadow-lg ${
                  active
                    ? "border-accent-blue/70 bg-accent-blue/10 shadow-[0_8px_24px_rgb(77_117_255_/_12%)]"
                    : "border-border bg-surface hover:border-border-strong hover:bg-surface-2"
                }`}
              >
                <CoinIcon symbol={hit.symbol} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold leading-tight">{hit.base}</span>
                  {hit.exchange === "bitunix" && <span className="block text-[10px] text-muted-2">Bitunix</span>}
                  <span className="mt-1.5 block truncate text-[11px] tabular-nums text-muted-2">
                    ${formatPrice(hit.entry, priceDecimals(hit.entry))}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1.5">
                  <span
                    className={`rounded px-1.5 py-px text-[9px] font-bold uppercase leading-[14px] ${
                      up
                        ? "bg-positive/15 text-positive"
                        : "bg-negative/15 text-negative"
                    }`}
                  >
                    {t(up ? "direction.long" : "direction.short")}
                  </span>
                  <span className="text-[15px] font-bold tabular-nums text-positive">
                    {Math.round(hit.confidence)}%
                  </span>
                </span>
              </button>
            );
          })}
          </div>
        </div>
      )}
    </section>
  );
}
