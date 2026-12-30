"use client";

import { Info } from "lucide-react";
import type { ConvictionScore } from "@/core/domain/analysis/conviction";
import { LockedOverlay } from "@/presentation/ui/locked-overlay";
import { Tooltip } from "@/presentation/ui/tooltip";
import { ConvictionRing } from "@/presentation/widgets/right-rail/conviction-ring";
import { useT, type Translate } from "@/presentation/hooks/use-translate";
import { domainMessageKey } from "@/shared/i18n/messages";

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
              {data.components.map((comp) => (
                <li key={comp.id} className="flex items-center gap-2 py-1.5 text-[13px] font-medium">
                  <span className="min-w-0 text-muted">{labelFor(t, comp.id) ?? comp.label}</span>
                  <Tooltip content={tooltipFor(t, comp.id) ?? comp.detail}>
                    <Info className="size-4" />
                  </Tooltip>
                  <span className="ml-auto font-bold tabular-nums">{comp.display}</span>
                </li>
              ))}
            </ul>
          </LockedOverlay>
        </div>
      )}
    </section>
  );
}
