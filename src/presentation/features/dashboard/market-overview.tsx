"use client";

import { CandlestickChart } from "lucide-react";
import type { AnalysisResult, MarketContext, SentimentData } from "@/core/domain/models";
import { buildConviction, type ConvictionScore } from "@/core/domain/analysis/conviction";
import { useT } from "@/presentation/hooks/use-translate";
import { Panel } from "@/presentation/features/dashboard/panel";
import { ConvictionScoreCard } from "@/presentation/widgets/right-rail/conviction-score-card";
import { MarketContextCard } from "@/presentation/widgets/right-rail/market-context-card";
import { MarketSentimentCard } from "@/presentation/widgets/right-rail/market-sentiment-card";
import { marketFallback, sentimentFallback } from "@/config/market-fallbacks";
import { DataStatus } from "@/presentation/ui/data-status";

const WAITING: ConvictionScore = { score: 0, grade: "F", interpretation: "", components: [] };

/**
 * The confidence ring for the setup currently on the chart.
 *
 * Built from the setup's own zone rather than from its headline confidence
 * alone, so the four contributions the card breaks out are the ones that
 * actually produced the number.
 */
function convictionFor(analysis: AnalysisResult | null | undefined): ConvictionScore {
  if (!analysis) return WAITING;
  const shape = analysis.pattern.shape;
  const setup = shape?.setup;
  const zone = shape?.zones?.find((z) => z.id === setup?.zoneId) ?? shape?.zones?.[0];
  if (!zone) return buildConviction({ confidence: analysis.pattern.confidence });
  return buildConviction({
    confidence: setup?.confidence ?? zone.confidence,
    narrowness: zone.narrowness,
    strength: zone.strength,
    touches: zone.touches,
  });
}

/**
 * Sentiment, context and confidence, side by side.
 *
 * These used to live in a right rail that the redesign removed. They are the
 * state of the market rather than of one chart, which is why they now open the
 * page instead of sitting beside it.
 */
export function MarketOverview({
  context,
  sentiment,
  analysis,
  pendingAnalysis = false,
  loading = false,
  onRefresh,
  refreshing,
  error,
  stale = false,
  lastUpdated,
}: {
  context: MarketContext | null;
  sentiment: SentimentData | null;
  analysis?: AnalysisResult | null;
  pendingAnalysis?: boolean;
  loading?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  error?: string | null;
  stale?: boolean;
  lastUpdated?: string | null;
}) {
  const { t } = useT();
  return (
    <Panel
      title={t("dashboard.marketOverview")}
      icon={<CandlestickChart className="size-5 text-accent-blue" />}
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      {(!loading || stale || error) && <DataStatus error={error} stale={stale} lastUpdated={lastUpdated} loading={loading} onRetry={onRefresh} />}
      <div className="grid gap-3.5 min-[760px]:grid-cols-2 xl:grid-cols-[1fr_1.2fr_1fr] [&>*]:min-w-0 min-[760px]:max-xl:[&>:last-child]:col-span-2">
        {loading && !error && !context && !sentiment ? (
          [0, 1].map((item) => (
            <div key={item} aria-label="Loading market data" className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
          ))
        ) : error && !context && !sentiment ? (
          <div className="cs-card flex min-h-72 items-center justify-center p-5 min-[760px]:col-span-2">
            <p className="text-center text-[13px] text-muted-2">{t("data.unavailable")}</p>
          </div>
        ) : (
          <>
            <MarketSentimentCard data={sentiment ?? sentimentFallback} />
            <MarketContextCard data={context ?? marketFallback} />
          </>
        )}
        <ConvictionScoreCard loading={pendingAnalysis} data={convictionFor(analysis)} />
      </div>
    </Panel>
  );
}
