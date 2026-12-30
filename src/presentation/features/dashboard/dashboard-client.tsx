"use client";

import { BitunixBanner } from "@/presentation/features/dashboard/bitunix-banner";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { rangeForTimeframe } from "@/core/application/market-data/history-plan";
import { isValidBinanceSymbol, normalizeUsdtSymbol } from "@/core/domain/market/symbol";
import type { Timeframe } from "@/core/domain/models";
import { setupSignature } from "@/core/domain/analysis/setup-signature";
import { AnalysisView } from "@/presentation/features/analysis/analysis-view";
import { ChartDataStatus } from "@/presentation/features/analysis/chart-data-status";
import { MarketOverview } from "@/presentation/features/dashboard/market-overview";
import { TopSetupsStrip } from "@/presentation/features/dashboard/top-setups-strip";
import { SignalsBoard } from "@/presentation/features/signals/signals-board";
import { useLiveAnalysis } from "@/presentation/hooks/use-live-analysis";
import { useMarketContext } from "@/presentation/hooks/use-market-context";
import { useDashboardSignals } from "@/presentation/hooks/use-scanner";
import { AppShell } from "@/presentation/layout/app-shell";
import { Reveal } from "@/presentation/ui/reveal";
import { useT } from "@/presentation/hooks/use-translate";

export function DashboardClient() {
  const { t } = useT();
  const { top, result, loading: scanLoading, error: scanError, failedCount, refresh, stale: scanStale, expired, lastUpdated: scanUpdated } = useDashboardSignals();
  const { context, sentiment, loading: marketLoading, refresh: refreshMarket, error: marketError, stale: marketStale, lastUpdated: marketUpdated } = useMarketContext(true);

  const [symbol, setSymbol] = useState<string | null>(null);
  const [selectedSignature, setSelectedSignature] = useState<string | undefined>(undefined);
  const [selectedTimeframe, setTimeframe] = useState<Timeframe>("15m");

  // A filled plan still has a chart even when no pending opportunity is
  // available. Never open an unverified setup or change a reader's selection.
  const initial = expired ? undefined : top[0]?.hit
    ?? result?.demand.find((hit) => !hit.verificationPending)
    ?? result?.supply.find((hit) => !hit.verificationPending);
  const activeSymbol = symbol ?? initial?.symbol ?? null;
  const timeframe = symbol ? selectedTimeframe : initial?.timeframe ?? selectedTimeframe;
  const range = rangeForTimeframe(timeframe);
  const signature = symbol ? selectedSignature : initial?.zoneBaseTime ? setupSignature(initial) : undefined;
  const selectionKey = `${activeSymbol}|${signature ?? ""}`;
  const [chosenFor, setChosenFor] = useState<string | null>(null);
  // A manual timeframe change may point to another setup for the same symbol.
  const activeSignature = chosenFor === selectionKey && signature?.split("|")[1] !== timeframe
    ? undefined : signature;

  const { analysis, error, history, loadMoreHistory, publishedTimeframe, connectionState, exchange, lastUpdated, setupState, setupError, retry } = useLiveAnalysis(
    activeSymbol ?? "BTCUSDT",
    timeframe,
    range,
    Boolean(activeSymbol),
    activeSignature,
  );

  // Move the chart to the interval the published plan was measured on, unless
  // the reader has picked one for this symbol themselves. Adjusting during
  // render is React's own pattern for state derived from a changing input; an
  // effect would paint the wrong chart first and then correct it.
  if (!activeSignature && publishedTimeframe && publishedTimeframe !== timeframe && chosenFor !== selectionKey) {
    setTimeframe(publishedTimeframe);
  }
  const chooseTimeframe = (next: Timeframe) => {
    setSymbol(activeSymbol);
    setSelectedSignature(signature);
    setChosenFor(selectionKey);
    setTimeframe(next);
  };

  const pick = (value: string, setupTimeframe?: Timeframe, signature?: string) => {
    const normalized = normalizeUsdtSymbol(value);
    if (!isValidBinanceSymbol(normalized)) return;
    if (normalized !== activeSymbol || setupTimeframe) setChosenFor(null);
    setSymbol(normalized);
    setSelectedSignature(signature);
    // The scan reports which interval it found the setup on. Landing on a
    // different one shows an empty plan for a symbol the strip just called a
    // setup, which reads as a bug rather than as a different timeframe.
    if (setupTimeframe) setTimeframe(setupTimeframe);
    if (typeof window !== "undefined" && window.matchMedia("(width < 1024px)").matches) {
      requestAnimationFrame(() => document.getElementById("selected-setup")?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        block: "start",
      }));
    }
  };

  return (
    <AppShell>
      <div className="flex flex-col gap-4 sm:gap-5">
        <MarketOverview
          context={context}
          sentiment={sentiment}
          analysis={analysis}
          pendingAnalysis={scanLoading || Boolean(activeSymbol && !analysis && !error)}
          loading={marketLoading}
          onRefresh={refreshMarket}
          refreshing={marketLoading}
          error={marketError}
          stale={marketStale}
          lastUpdated={marketUpdated}
        />

        <SignalsBoard
          market={result?.market}
          expired={expired}
          demand={result?.demand ?? []}
          supply={result?.supply ?? []}
          demandTotal={result?.demandTotal ?? 0}
          supplyTotal={result?.supplyTotal ?? 0}
          loading={scanLoading}
          error={scanError}
          onRefresh={refresh}
          failedCount={failedCount}
          maxHeight={352}
          onSelect={pick}
          stale={scanStale}
          lastUpdated={scanUpdated}
        />

        <BitunixBanner />
        <section className="cs-panel flex flex-col gap-6 p-4 sm:p-5">
          <TopSetupsStrip
            stale={scanStale}
            setups={top}
            loading={scanLoading}
            activeSignature={activeSignature}
            expired={expired}
            onSelect={pick}
            error={scanError ?? (failedCount > 0 ? t("scan.partialFailure", { count: failedCount }) : null)}
            lastUpdated={scanUpdated}
            onRetry={refresh}
          />
        </section>
        {activeSymbol && (
          <section id="selected-setup" className="scroll-mt-24 cs-panel flex flex-col gap-6 p-4 sm:p-5">
            <ChartDataStatus retained={Boolean(analysis?.levels?.length)} connectionState={connectionState} exchange={exchange} lastUpdated={lastUpdated} setupState={setupState} setupError={setupError} historyError={history?.error} retry={retry} />

            {error && !analysis && (
              <div className="rounded-2xl border border-negative/30 bg-negative/10 px-4 py-3 text-[12.5px] text-negative">
                {error}
              </div>
            )}

            {!analysis && !error && (
              <div className="flex h-64 items-center justify-center text-muted-2">
                <Loader2 className="size-6 animate-spin" />
              </div>
            )}

            {analysis && (
              <Reveal step={3}>
                <AnalysisView
                  data={analysis}
                  connectionState={connectionState}
                  lastUpdated={lastUpdated}
                  dashboard
                  timeframe={timeframe}
                  onTimeframeChange={chooseTimeframe}
                  range={range}
                  history={history}
                  onLoadMoreHistory={loadMoreHistory}
                />
              </Reveal>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
