"use client";

import { Info, Layers, Repeat2, ScanLine, Timer, type LucideIcon } from "lucide-react";
import type { ConvictionScore } from "@/core/domain/analysis/conviction";
import { LockedOverlay } from "@/presentation/ui/locked-overlay";
import { Tooltip } from "@/presentation/ui/tooltip";
import { ConvictionRing } from "@/presentation/widgets/right-rail/conviction-ring";
import { useT, type Translate } from "@/presentation/hooks/use-translate";
import { domainMessageKey } from "@/shared/i18n/messages";

// Published setups retain the score but can lack the original zone measurements.
// Explain the factors without presenting reconstructed values as exact points.
const factorIcons: Record<string, LucideIcon> = {
  quality: ScanLine, freshness: Timer, touches: Repeat2, base: Layers,
};

/** The name of a contribution, in the reader's language. */
function labelFor(t: Translate, id: string): string | undefined {
  const key = domainMessageKey(
    "conviction",
    { quality: "zoneQuality", freshness: "zoneFreshness", touches: "touchPenalty", base: "baseScore" }[id] ?? id,
  );
  return key ? t(key) : undefined;
}

/** What each contribution to the score is measuring. */
function tooltipFor(t: Translate, id: string): string | undefined {
  const key = domainMessageKey("conviction", id);
  return key ? t(key) : undefined;
}

export function ConvictionScoreCard({ data, loading }: { data: ConvictionScore; loading: boolean }) {
  const { t } = useT();
  const waiting = data.components.length === 0;

  return (
    <section className="cs-card @container flex flex-col p-4">
      <h3 className="flex items-center gap-2 text-base font-bold">
        {t("rail.confidenceScore")}
        <Tooltip content={t("rail.confidenceHelp")}><Info className="size-4" /></Tooltip>
      </h3>
      {waiting ? (
        <div className="flex flex-1 items-center justify-center py-6" role="status">
          {loading ? (
            <div role="img" aria-label={t("rail.waitingForData")} className="size-32 animate-pulse rounded-full border-[10px] border-surface-3" />
          ) : (
            <span className="text-sm text-muted">{t("metric.unavailable")}</span>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 pt-3 @[392px]:flex-row @[392px]:gap-5">
          <ConvictionRing score={data.score} />
          <LockedOverlay feature="convictionDetail" className="w-full min-w-0 @[392px]:flex-1">
            <ul className="divide-y divide-border">
              {data.components.map((comp) => {
                const Icon = factorIcons[comp.id] ?? Layers;
                return (
                  <li key={comp.id} className="flex items-center gap-2 py-2 text-[13px] font-medium">
                    <Icon aria-hidden className="size-4 shrink-0 text-accent-2" />
                    <span className="min-w-0 flex-1">{labelFor(t, comp.id) ?? comp.label}</span>
                    <Tooltip content={tooltipFor(t, comp.id) ?? comp.detail}>
                      <Info className="size-4" />
                    </Tooltip>
                  </li>
                );
              })}
            </ul>
          </LockedOverlay>
        </div>
      )}
    </section>
  );
}
