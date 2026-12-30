"use client";

import { CandlestickChart, Loader2 } from "lucide-react";
import type { TopSetup } from "@/core/application/scanner/supply-demand-scan-service";
import type { Timeframe } from "@/core/domain/models";
import { setupSignature } from "@/core/domain/analysis/setup-signature";
import { useT } from "@/presentation/hooks/use-translate";
import { CoinIcon } from "@/presentation/ui/coin-icon";
import { formatPrice, priceDecimals } from "@/shared/lib/format";
import { DataStatus } from "@/presentation/ui/data-status";

/** Render each available opportunity once, including when only one qualifies. */
export function TopSetupsStrip({
  setups,
  loading,
  activeSignature,
  expired = false,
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
  activeSignature?: string;
  expired?: boolean;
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

      {expired ? (
        <p role="status" className="mt-3 text-xs text-warning">{t("signals.expired")}</p>
      ) : loading && setups.length === 0 ? (
        <div className="mt-5 flex h-20 items-center justify-center text-muted-2">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : (error || stale) && setups.length === 0 ? (
        <p className="mt-5 py-6 text-center text-[12px] text-muted-2">{t("data.unavailable")}</p>
      ) : setups.length === 0 ? (
        <p className="mt-5 py-6 text-center text-[12px] text-muted-2">{t("dashboard.noSetups")}</p>
      ) : (
        <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3">
          {setups.map(({ hit }) => {
            const up = hit.direction === "long";
            const signature = setupSignature(hit);
            const active = signature === activeSignature;
            return (
              <button
                key={signature}
                type="button"
                title={hit.exchange === null ? t("chart.sourceUnverified") : undefined}
                onClick={() => onSelect(hit.symbol, hit.timeframe, signature)}
                aria-pressed={active}
                className={`flex min-w-0 items-center gap-2 rounded-xl border px-3 py-3 text-left transition-[border-color,background-color,box-shadow] duration-200 hover:shadow-lg hover:shadow-black/20 focus-visible:shadow-lg ${
                  active
                    ? "border-accent-blue/70 bg-accent-blue/10 shadow-[0_8px_24px_rgb(77_117_255_/_12%)]"
                    : "border-border bg-surface hover:border-border-strong hover:bg-surface-2"
                }`}
              >
                <CoinIcon symbol={hit.symbol} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-bold leading-tight">
                    <span className="[overflow-wrap:anywhere]">{hit.base}</span>
                    <span className="text-[10px] font-medium text-muted">{hit.timeframe}</span>
                  </span>
                  <span className="mt-1.5 block text-[11px] tabular-nums text-muted [overflow-wrap:anywhere]">
                    {t("plan.entry")}{" "}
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
      )}
    </section>
  );
}
