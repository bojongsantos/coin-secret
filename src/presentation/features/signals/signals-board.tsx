"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CandlestickChart,
  Loader2,
  Lock,
  RefreshCw,
} from "lucide-react";
import type { SdScanHit } from "@/core/application/scanner/supply-demand-scan-service";
import { setupSignature } from "@/core/domain/analysis/setup-signature";
import { useT, type Translate } from "@/presentation/hooks/use-translate";
import { CoinIcon } from "@/presentation/ui/coin-icon";
import { statusMessageKey, type MessageKey } from "@/shared/i18n/messages";
import { formatCompact } from "@/shared/lib/format";
import { StatusIcon } from "@/presentation/ui/status-icon";
import { DataStatus } from "@/presentation/ui/data-status";
import { usePlan } from "@/presentation/features/access/plan-provider";

/** The chip stays dark so its status icon does not compete with confidence. */
function StatusPill({ status, t, prominent = false }: { status: string; t: Translate; prominent?: boolean }) {
  const key = statusMessageKey(status);
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface font-medium text-foreground ${prominent ? "px-2.5 py-1.5 text-[10px]" : "px-2 py-1.5 text-[9px]"}`}>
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
      <span className={`${prominent ? "w-12 text-[10px]" : "w-10 text-[9px]"} shrink-0 text-right font-medium tabular-nums text-muted`}>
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
          <p className={`truncate font-bold leading-tight ${prominent ? "text-[15px]" : "text-[13px]"}`}>
            {hit.base}
            <span className={`${prominent ? "text-[10px]" : "text-[9px]"} font-medium text-muted-2`}>/USDT</span>
          </p>
          <p className={`mt-1 flex items-center gap-1.5 leading-tight tabular-nums ${prominent ? "text-[10px]" : "text-[9px]"}`}>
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
        className={`text-center font-bold tabular-nums ${prominent ? "text-[14px]" : "text-[12px]"} ${
          hit.direction === "long" ? "text-positive" : "text-negative"
        }`}
      >
        {Math.round(hit.confidence)}%
      </span>

      <div className="flex flex-col items-center justify-center gap-1">
        <StatusPill status={hit.status} t={t} prominent={prominent} />
        {hit.exchange === "bitunix" && <span className="text-[9px] text-muted-2">Bitunix</span>}
        {hit.exchange === null && <span className="text-[9px] text-warning">{t("chart.sourceUnverified")}</span>}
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
  totalCount,
  loading,
  unavailable,
  t,
  maxHeight,
  onSelect,
}: {
  title: MessageKey;
  hits: SdScanHit[];
  totalCount: number;
  loading: boolean;
  unavailable: boolean;
  t: Translate;
  maxHeight: number;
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
    <section className="cs-card flex min-w-0 flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className={`${dashboard ? "text-[17px]" : "text-[15px]"} font-bold tracking-tight`}>{t(title)}</h3>
        {!showBlurredPreview && !loading && !unavailable && (
          <span className="text-[11px] text-muted-2">{t("zones.setupCount", { count: totalCount })}</span>
        )}
      </div>

      <div className={`cs-signal-labels mt-5 hidden gap-2 pb-2 font-medium uppercase text-muted sm:grid ${dashboard ? "text-[9px]" : "text-[8px]"}`}>
        <span>{t("zones.pair")}</span>
        <span>{t("zones.volume24h")}</span>
        <span className="text-center">{t("zones.confidence")}</span>
        <span className="text-center">{t("zones.status")}</span>
      </div>

      {/* The board carries a couple of hundred pairs; the column scrolls
          rather than the page growing to the length of the longest side. */}
      <div
        className={`-mx-1 min-h-[220px] px-1 ${showBlurredPreview ? "overflow-hidden" : "scrollbar-thin overflow-y-auto"}`}
        style={showBlurredPreview ? undefined : { maxHeight }}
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
          <p className="px-3 py-10 text-center text-[12px] text-muted-2">{t("zones.empty")}</p>
        ) : (
          <div className="space-y-0.5">
            {hits.map((hit) => (
              <SetupRow key={`${hit.symbol}-${hit.timeframe}`} hit={hit} max={max} t={t} onSelect={onSelect} />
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
  demand,
  supply,
  demandTotal = demand.length,
  supplyTotal = supply.length,
  loading,
  error,
  onRefresh,
  failedCount = 0,
  maxHeight = 600,
  onSelect,
  stale = false,
  lastUpdated,
}: {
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
  const { t } = useT();
  return (
    <div className="cs-panel relative p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-[22px] font-bold tracking-tight sm:text-[24px]">
          <CandlestickChart className="size-6 text-accent-blue" />
          {t("nav.signals")}
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="cs-primary inline-flex h-8 items-center gap-2 rounded-lg px-3 text-[11px] font-semibold text-white disabled:opacity-50"
        >
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          {t("common.refresh")}
        </button>
      </div>

      <DataStatus error={error ?? (failedCount > 0 ? t("scan.partialFailure", { count: failedCount }) : null)} stale={stale} lastUpdated={lastUpdated} loading={loading} onRetry={onRefresh} />

      <div className="mt-7 grid gap-3.5 xl:grid-cols-2 [&>*]:min-w-0">
        <Column title="signals.longSetup" hits={demand} totalCount={demandTotal} loading={loading} unavailable={Boolean(error || stale || failedCount)} t={t} maxHeight={maxHeight} onSelect={onSelect} />
        <Column title="signals.shortSetup" hits={supply} totalCount={supplyTotal} loading={loading} unavailable={Boolean(error || stale || failedCount)} t={t} maxHeight={maxHeight} onSelect={onSelect} />
      </div>
    </div>
  );
}
