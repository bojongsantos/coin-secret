"use client";

import type { SentimentData } from "@/core/domain/models";
import { Info } from "lucide-react";
import { Tooltip } from "@/presentation/ui/tooltip";
import { Gauge } from "@/presentation/ui/gauge";
import { useT } from "@/presentation/hooks/use-translate";


export function MarketSentimentCard({ data }: { data: SentimentData }) {
  const { t } = useT();
  if (data.available === false) {
    return (
      <section className="cs-card p-5">
        <h3 className="text-[16px] font-semibold">{t("rail.marketSentiment")}</h3>
        <p className="mt-4 rounded-lg border border-border bg-surface-2 px-3 py-5 text-center text-sm text-muted-2">
          {t("rail.sentimentUnavailable")}
        </p>
      </section>
    );
  }

  return (
    <section className="cs-card flex flex-col p-4">
      <h3 className="flex items-center gap-2 text-base font-bold">
        {t("rail.marketSentiment")}
        <Tooltip content={t("rail.sentimentHelp")}><Info className="size-4" /></Tooltip>
      </h3>
      <div className="flex flex-1 items-center justify-center py-5">
        <div className="flex w-full flex-col items-center gap-1.5">
          <Gauge score={data.score} label={data.label} />
          <a className="text-xs text-muted-2 hover:text-accent-2" href="https://alternative.me/crypto/fear-and-greed-index/" target="_blank" rel="noopener noreferrer">Alternative.me</a>
        </div>
      </div>
      <div className="flex justify-between gap-2 border-t border-border pt-3 text-xs font-medium text-muted">
        <span><span className="mr-1.5 inline-block size-2 rounded-full bg-negative" />{data.distribution.at(0)?.label}</span>
        <span>{data.distribution.at(-1)?.label}<span className="ml-1.5 inline-block size-2 rounded-full bg-positive" /></span>
      </div>
    </section>
  );
}
