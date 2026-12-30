"use client";

import { useT } from "@/presentation/hooks/use-translate";
import { Loader2, Radar, RefreshCw } from "lucide-react";
import type { ScannerOpportunity } from "@/core/domain/models";
import { usePlan } from "@/presentation/features/access/plan-provider";
import { OpportunityCard } from "@/presentation/features/scanner/opportunity-card";
import { LockedOverlay } from "@/presentation/ui/locked-overlay";

const FREE_VISIBLE = 2;

interface ScannerViewProps {
  data: ScannerOpportunity[];
  total?: number;
  loading?: boolean;
  unavailable?: boolean;
  onRun?: () => void;
}

export function ScannerView({ data, total = data.length, loading, unavailable, onRun }: ScannerViewProps) {
  const { t } = useT();
  const { canAccess } = usePlan();
  const extended = canAccess("scannerExtended");
  const visible = extended ? data : data.slice(0, FREE_VISIBLE);
  const hiddenCount = extended ? 0 : Math.max(0, total - visible.length);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Radar className="size-4.5 text-accent-2" />
            {t("scanner.title")}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {(loading || unavailable) && !total ? null : t("zones.setupCount", { count: total })}
          </p>
        </div>
        <button
          type="button"
          onClick={onRun}
          disabled={loading}
          className="cs-icon-button" title={t("common.refresh")} aria-label={t("common.refresh")} aria-busy={loading}
        >
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        </button>
      </div>

      {data.length > 0 && <p className="text-sm text-muted">{t("scanner.subtitle")}</p>}
      {data.length === 0 && !loading && !unavailable && (
        <div className="rounded-lg border border-border bg-surface-2 px-4 py-6 text-center text-[12px] text-muted-2">
          {t("dashboard.noSetups")}
        </div>
      )}

      <div className="pb-1">
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))]">
          {visible.map((opp) => (
            <OpportunityCard key={opp.signature ?? `${opp.pair.symbol}|${opp.timeframe}`} data={opp} />
          ))}
          {!extended && hiddenCount > 0 && (
            <LockedOverlay feature="scannerExtended" className="w-full min-w-0">
              <div className="flex h-44 items-center justify-center rounded-xl border border-border bg-surface-2 text-xs text-muted-2">
                {t("zones.moreSetups", { count: hiddenCount })}
              </div>
            </LockedOverlay>
          )}
        </div>
      </div>
    </section>
  );
}
