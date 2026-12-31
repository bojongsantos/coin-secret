"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CandlestickChart,
  Loader2,
  Info,
  Lock,
  RefreshCw,
} from "lucide-react";
import { filterSignals, NEAR_ENTRY_PERCENT, type SignalFilter } from "@/core/domain/analysis/signal-filters";
import type { SdMarketSnapshot, SdScanHit } from "@/core/application/scanner/supply-demand-scan-service";
import { setupSignature } from "@/core/domain/analysis/setup-signature";
import { useT, type Translate } from "@/presentation/hooks/use-translate";
import { Tooltip } from "@/presentation/ui/tooltip";
import { CoinIcon } from "@/presentation/ui/coin-icon";
import { statusMessageKey, type MessageKey } from "@/shared/i18n/messages";
import { formatCompact } from "@/shared/lib/format";
import { StatusIcon } from "@/presentation/ui/status-icon";
import { DataStatus } from "@/presentation/ui/data-status";
import { usePlan } from "@/presentation/features/access/plan-provider";

import { SignalHistory } from "./signal-history";

const ACTIVE_FILTERS = ["all", "ready", "near", "running", "target"] as const;
type BoardFilter = SignalFilter | "history" | "missed";
const ALL_FILTERS: readonly BoardFilter[] = [...ACTIVE_FILTERS, "history", "missed"];

/** The chip stays dark so its status icon does not compete with confidence. */
function StatusPill({ status, t, prominent = false }: { status: string; t: Translate; prominent?: boolean }) {
  const key = statusMessageKey(status);
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface font-medium text-foreground ${prominent ? "px-2.5 py-1.5 text-[11px]" : "px-2 py-1.5 text-[11px]"}`}>
      <StatusIcon status={status} size={prominent ? 20 : 17} />
      {key ? t(key) : status}
    </span>
  );
}

/** Volume as a bar relative to the largest row in this column, plus the figure. */
function VolumeBar({ volume, max, prominent = false }: { volume: number; max: number; prominent?: boolean }) {
  const percent = Math.max(4, Math.min(100, (volume / Math.max(max, 1)) * 100));
  return (
    <div className="flex items-center gap-2.5">
      <div className={`w-full overflow-hidden rounded-full bg-surface-3 ${prominent ? "h-2 max-w-[180px]" : "h-1.5 max-w-[150px]"}`}>
        <div
          className="h-full rounded-full bg-gradient-to-r from-accent-blue/70 to-accent-blue"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className={`${prominent ? "w-12 text-[11px]" : "w-10 text-[11px]"} shrink-0 text-right font-medium tabular-nums text-muted`}>
        {formatCompact(volume)}
      </span>
    </div>
  );
}

/**
 * One setup.
 *
 * The standalone board links to a separate analysis tab. On the dashboard the
 * same row becomes a button that selects the chart already present below it.
 */
function SetupRowContent({ hit, max, t, prominent = false }: { hit: SdScanHit; max: number; t: Translate; prominent?: boolean }) {
  const up = hit.change24h >= 0;
  return (
    <>
      <div className="flex min-w-0 items-center gap-2.5">
        <CoinIcon symbol={hit.symbol} size={prominent ? 32 : 26} />
        <div className="min-w-0">
          <p className={`[overflow-wrap:anywhere] font-bold leading-tight ${prominent ? "text-[15px]" : "text-[13px]"}`}>
            {hit.base}
            <span className={`${prominent ? "text-[11px]" : "text-[11px]"} font-medium text-muted-2`}>/USDT</span>
          </p>
          <p className={`mt-1 flex flex-wrap items-center gap-1.5 leading-tight tabular-nums ${prominent ? "text-[11px]" : "text-[11px]"}`}>
            <span className={up ? "text-positive" : "text-negative"}>
              {up ? "+" : ""}
              {hit.change24h.toFixed(2)}%
            </span>
            <span className="rounded bg-surface-3 px-1.5 py-px font-bold text-muted">
              {hit.timeframe}
            </span>
          </p>
        </div>
      </div>

      <div className="hidden min-w-0 sm:block">
        <VolumeBar volume={hit.volume24h} max={max} prominent={prominent} />
      </div>

      <span
        className={`text-center font-bold tabular-nums ${prominent ? "text-[15px]" : "text-[14px]"} ${
          hit.direction === "long" ? "text-positive" : "text-negative"
        }`}
      >
        {Math.round(hit.confidence)}%
      </span>

      <div className="flex flex-col items-center justify-center gap-1">
        {hit.verificationPending ? (
          <span className="text-[11px] font-medium text-warning">{t("signals.verifying")}</span>
        ) : (
          <StatusPill status={hit.status} t={t} prominent={prominent} />
        )}
        {hit.exchange === null && <span className="text-[11px] text-warning">{t("chart.sourceUnverified")}</span>}
      </div>
    </>
  );
}

const ROW_CLASS =
  "cs-signal-row grid w-full items-center gap-2 rounded-lg py-2.5 text-left transition-colors hover:bg-surface-3/70";

function SetupRow({
  hit,
  max,
  t,
  onSelect,
}: {
  hit: SdScanHit;
  max: number;
  t: Translate;
  onSelect?: (symbol: string, timeframe: SdScanHit["timeframe"], signature: string) => void;
}) {
  const prominent = Boolean(onSelect);
  return onSelect ? (
    <button type="button" onClick={() => onSelect(hit.symbol, hit.timeframe, setupSignature(hit))} className={`${ROW_CLASS} py-3 transition-[background-color,transform] duration-200 hover:-translate-y-px`}>
      <SetupRowContent hit={hit} max={max} t={t} prominent={prominent} />
    </button>
  ) : (
    <Link
      href={`/analysis?symbol=${encodeURIComponent(hit.symbol)}&tf=${encodeURIComponent(hit.timeframe)}&setup=${encodeURIComponent(setupSignature(hit))}`}
      target="_blank"
      rel="noopener noreferrer"
      className={ROW_CLASS}
    >
      <SetupRowContent hit={hit} max={max} t={t} />
    </Link>
  );
}

/** A locked row silhouette. It suggests more results without repeating or exposing Pro data. */
function LockedPreviewRow({ variant }: { variant: 0 | 1 }) {
  return (
    <div className={`${ROW_CLASS} py-3`}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={`size-8 shrink-0 rounded-full bg-gradient-to-br ${
            variant === 0
              ? "from-accent-blue/60 to-positive/30"
              : "from-warning/50 to-negative/30"
          }`}
        />
        <span className="min-w-0 flex-1 space-y-2">
          <span className={`block h-3 rounded-full bg-foreground/45 ${variant === 0 ? "w-20" : "w-14"}`} />
          <span className={`block h-2 rounded-full bg-muted/40 ${variant === 0 ? "w-12" : "w-16"}`} />
        </span>
      </div>

      <div className="hidden items-center gap-2.5 sm:flex">
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
          <span
            className={`block h-full rounded-full bg-accent-blue ${variant === 0 ? "w-4/5" : "w-3/5"}`}
          />
        </span>
        <span className={`h-2 rounded-full bg-muted/35 ${variant === 0 ? "w-10" : "w-8"}`} />
      </div>

      <span className={`mx-auto block h-3 rounded-full bg-positive/45 ${variant === 0 ? "w-8" : "w-7"}`} />
      <span className={`mx-auto block h-7 rounded-full bg-surface-3 ${variant === 0 ? "w-24" : "w-20"}`} />
    </div>
  );
}

function Column({
  title,
  hits,
  filtered,
  totalCount,
  loading,
  unavailable,
  t,
  maxHeight,
  onSelect,
}: {
  title: MessageKey;
  hits: SdScanHit[];
  filtered: boolean;
  totalCount: number;
  loading: boolean;
  unavailable: boolean;
  t: Translate;
  maxHeight?: number;
  onSelect?: (symbol: string, timeframe: SdScanHit["timeframe"], signature: string) => void;
}) {
  const { authenticated, canAccess } = usePlan();
  const pathname = usePathname();
  const max = Math.max(1, ...hits.map((hit) => hit.volume24h));
  const hiddenCount = Math.max(0, totalCount - hits.length);
  const dashboard = Boolean(onSelect);
  const restricted = !canAccess("signals");
  const showBlurredPreview = restricted && dashboard && hits.length > 0;
  return (
    <section className="cs-card flex min-w-0 flex-col p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className={`${dashboard ? "text-[17px]" : "text-[15px]"} font-bold tracking-tight`}>{t(title)}</h3>
        {!showBlurredPreview && !loading && !unavailable && (
          <span className="text-xs text-muted">{t("zones.setupCount", { count: totalCount })}</span>
        )}
      </div>

      <div className="cs-signal-labels mt-4 hidden gap-2 border-b border-border pb-2 text-[11px] font-semibold uppercase text-muted sm:grid">
        <span>{t("zones.pair")}</span>
        <span>{t("zones.volume24h")}</span>
        <span className="text-center">{t("zones.confidence")}</span>
        <span className="text-center">{t("zones.status")}</span>
      </div>

      {/* The board carries a couple of hundred pairs; the column scrolls
          rather than the page growing to the length of the longest side. */}
      <div
        className={`-mx-1 mt-1 px-1 ${showBlurredPreview ? "overflow-hidden" : "scrollbar-thin overflow-y-auto"}`}
        style={showBlurredPreview ? undefined : { maxHeight: maxHeight ?? "max(20rem, calc(100dvh - 21rem))" }}
      >
        {loading && hits.length === 0 ? (
          <div className="space-y-3 py-4" aria-hidden="true">
            {[0, 1, 2].map((row) => (
              <div key={row} className="h-12 animate-pulse rounded-lg bg-surface-3/45" />
            ))}
          </div>
        ) : unavailable && hits.length === 0 ? (
          <p className="px-3 py-10 text-center text-[12px] text-muted-2">{t("data.unavailable")}</p>
        ) : hits.length === 0 ? (
          <p className="px-3 py-10 text-center text-[12px] text-muted-2">{t(filtered ? "signals.filteredEmpty" : "zones.empty")}</p>
        ) : (
          <div className="divide-y divide-border/65">
            {hits.map((hit) => (
              <SetupRow key={setupSignature(hit)} hit={hit} max={max} t={t} onSelect={onSelect} />
            ))}
          </div>
        )}
        {showBlurredPreview && (
          <div
            aria-hidden="true"
            className="relative h-[108px] select-none overflow-hidden [mask-image:linear-gradient(to_bottom,black_0%,black_32%,transparent_96%)]"
          >
            <div className="space-y-0.5 opacity-55 blur-[3px]">
              <LockedPreviewRow variant={0} />
              <LockedPreviewRow variant={1} />
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-surface-2/90" />
          </div>
        )}
      </div>
      {restricted && (
        <Link
          href={authenticated ? "/pricing" : `/login?next=${encodeURIComponent(pathname)}`}
          className="cs-primary mt-4 flex items-center justify-center gap-2 rounded-full px-4 py-3 text-[13px] font-semibold text-white"
          title={hiddenCount > 0 ? t("zones.moreSetups", { count: hiddenCount }) : undefined}
        >
          <Lock className="size-3.5" aria-hidden /> {t(authenticated ? "common.unlockPro" : "account.signIn")}
        </Link>
      )}
    </section>
  );
}

/**
 * The full signals board.
 *
 * Free readers receive three rows per side from the API. The totals let the UI
 * state plainly how many more are available without sending those rows.
 */
export function SignalsBoard({
  market = [],
  expired = false,
  demand,
  supply,
  demandTotal = demand.length,
  supplyTotal = supply.length,
  loading,
  error,
  onRefresh,
  failedCount = 0,
  maxHeight,
  onSelect,
  stale = false,
  lastUpdated,
}: {
  market?: SdMarketSnapshot[];
  expired?: boolean;
  demand: SdScanHit[];
  supply: SdScanHit[];
  demandTotal?: number;
  supplyTotal?: number;
  loading: boolean;
  error: string | null;
  stale?: boolean;
  lastUpdated?: string | null;
  onRefresh: () => void;
  failedCount?: number;
  /** How tall each column may grow before it scrolls on its own. */
  maxHeight?: number;
  /** Dashboard rows select the chart in place; the standalone page omits this and opens analysis separately. */
  onSelect?: (symbol: string, timeframe: SdScanHit["timeframe"], signature: string) => void;
}) {
  const { t, locale } = useT();
  const { canAccess } = usePlan();
  const [selected, setSelected] = useState<BoardFilter>("all");
  // Free rows are only a preview. Never imply they represent a filtered
  // full scan, or keep history mounted when access changes.
  const full = canAccess("signals");
  const filter = full ? selected : "all";
  const archive = filter === "history" || filter === "missed";
  const paused = expired && (filter === "ready" || filter === "near");
  const longs = archive ? [] : filterSignals(demand, filter, market);
  const shorts = archive ? [] : filterSignals(supply, filter, market);
  const filtered = filter !== "all";
  const unavailable = Boolean(error || stale || failedCount);
  const scanTime = lastUpdated && Number.isFinite(Date.parse(lastUpdated))
    ? new Date(lastUpdated).toLocaleTimeString(locale === "id" ? "id-ID" : "en-GB", { hour12: false, timeZoneName: "short" })
    : null;
  return (
    <div className="cs-panel relative p-3 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight sm:text-[1.375rem]">
          <CandlestickChart className="size-6 text-accent-blue" />
          {t("nav.signals")}
          {full && <Tooltip content={t("signals.filterHelp", { percent: NEAR_ENTRY_PERCENT })}><Info className="size-4" /></Tooltip>}
        </h2>
        {!archive && <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title={t("common.refresh")}
          aria-busy={loading}
          className="cs-icon-button"
        >
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          <span className="sr-only">{t("common.refresh")}</span>
        </button>}
      </div>

      {full && (
        <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label={t("nav.signals")}>
          {(onSelect ? ACTIVE_FILTERS : ALL_FILTERS).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={filter === item}
              onClick={() => setSelected(item)}
              className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors sm:min-h-9 ${
                filter === item
                  ? "border-accent-blue/60 bg-accent-blue/15 text-foreground"
                  : "border-border bg-surface text-muted hover:text-foreground"
              }`}
            >
              {t(`signals.filter.${item}`)}
            </button>
          ))}
        </div>
      )}

      {archive ? (
        <SignalHistory key={filter} missedOnly={filter === "missed"} />
      ) : (
        <>
          {(!loading || stale || error || failedCount > 0) && <DataStatus error={error ?? (failedCount > 0 ? t("scan.partialFailure", { count: failedCount }) : null)} stale={stale} lastUpdated={lastUpdated} loading={loading} onRetry={onRefresh} />}
          {stale && scanTime && (
            <p className="mt-2 text-xs text-warning">{t("signals.delayed", { time: scanTime })}</p>
          )}
          {filter === "near" && !paused && (
            <p className="mt-3 text-xs text-muted">{t("signals.filterHint", { percent: NEAR_ENTRY_PERCENT })}</p>
          )}
          {paused ? (
            <p role="status" className="mt-3 text-xs text-warning">{t("signals.expired")}</p>
          ) : (
            <div key={filter} className="mt-4 grid items-start gap-3.5 xl:grid-cols-2 [&>*]:min-w-0">
              <Column title="signals.longSetup" hits={longs} filtered={filtered} totalCount={filtered ? longs.length : demandTotal} loading={loading} unavailable={unavailable} t={t} maxHeight={maxHeight} onSelect={onSelect} />
              <Column title="signals.shortSetup" hits={shorts} filtered={filtered} totalCount={filtered ? shorts.length : supplyTotal} loading={loading} unavailable={unavailable} t={t} maxHeight={maxHeight} onSelect={onSelect} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
