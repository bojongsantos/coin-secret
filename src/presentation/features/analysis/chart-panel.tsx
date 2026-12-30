"use client";

import { useCallback, useEffect, useRef, type MutableRefObject } from "react";
import {
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  LineSeries,
  LineStyle,
  type AutoscaleInfo,
  type IChartApi,
  type IPanePrimitive,
  type IPrimitivePaneView,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LineWidth,
  type PaneAttachedParameter,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  type HistoryRange,
} from "@/core/application/market-data/history-plan";
import { Download } from "lucide-react";
import { TIMEFRAMES, TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import { EXPORT_CHART_HEIGHT, EXPORT_CHART_WIDTH } from "@/presentation/features/analysis/share-image";
import type { Candle, ChartData, PatternSummary, Timeframe, TradeLevel } from "@/core/domain/models";
import { formatPrice } from "@/shared/lib/format";
import { usePlan } from "@/presentation/features/access/plan-provider";
import { useTheme } from "@/presentation/hooks/use-ui-preference";
import { useT } from "@/presentation/hooks/use-translate";
import { CoinIcon } from "@/presentation/ui/coin-icon";
import type { HistoryState, LiveAnalysis } from "@/presentation/hooks/use-live-analysis";
import { chartCandleUpdates } from "./chart-updates";
import { chartTimeFormatters } from "./chart-time";
import styles from "./chart-panel.module.css";

function chartRenderScale(container: HTMLElement): number {
  return Number(getComputedStyle(container).getPropertyValue("--chart-render-scale")) || 1;
}

/**
 * Draws a single text label centered inside a zone box on the chart pane.
 * Attached at chart level so it is always rendered, with the text clamped so
 * it stays fully inside the zone (both horizontally and vertically).
 */
class ZoneLabelPrimitive implements IPanePrimitive<Time> {
  private _chart: IChartApi | null = null;
  private _priceSeries: ISeriesApi<"Candlestick"> | null = null;
  private _text: string;
  private _color: string;
  private _timeFrom: Time;
  private _timeTo: Time;
  private _priceTop: number;
  private _priceBottom: number;

  constructor(text: string, color: string, timeFrom: Time, timeTo: Time, priceTop: number, priceBottom: number) {
    this._text = text;
    this._color = color;
    this._timeFrom = timeFrom;
    this._timeTo = timeTo;
    this._priceTop = priceTop;
    this._priceBottom = priceBottom;
  }

  /** Called by the chart when attached. */
  attached(param: PaneAttachedParameter<Time>) {
    this._chart = param.chart as IChartApi;
    param.requestUpdate();
  }

  detached() {
    this._chart = null;
    this._priceSeries = null;
  }

  setPriceSeries(series: ISeriesApi<"Candlestick">) {
    this._priceSeries = series;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [
      {
        zOrder: () => "top" as const,
        renderer: () => ({
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context }) => {
              const ts = this._chart?.timeScale();
              const idxFrom = ts?.timeToIndex(this._timeFrom, true);
              const idxTo = ts?.timeToIndex(this._timeTo, true);
              if (idxFrom === null || idxFrom === undefined || idxTo === null || idxTo === undefined) return;
              const xFrom = ts?.logicalToCoordinate(idxFrom as never);
              const xTo = ts?.logicalToCoordinate(idxTo as never);
              if (xFrom === null || xFrom === undefined || xTo === null || xTo === undefined) return;
              const yTop = this._priceSeries?.priceToCoordinate(this._priceTop);
              const yBottom = this._priceSeries?.priceToCoordinate(this._priceBottom);
              if (yTop === null || yTop === undefined || yBottom === null || yBottom === undefined) return;
              const left = Math.min(xFrom, xTo);
              const right = Math.max(xFrom, xTo);
              const top = Math.min(yTop, yBottom);
              const bottom = Math.max(yTop, yBottom);
              if (right - left < 4 || bottom - top < 4) return;

              context.font = `italic 700 ${this._chart?.options().layout.fontSize ?? 11}px Inter, system-ui, sans-serif`;
              context.textAlign = "center";
              context.textBaseline = "middle";
              const textW = context.measureText(this._text).width;
              const textH = 14;

              // Center inside the zone box, clamped so the text never pokes out.
              const cx = (left + right) / 2;
              const cy = (top + bottom) / 2;
              const x = Math.min(Math.max(cx, left + textW / 2 + 4), right - textW / 2 - 4);
              const y = Math.min(Math.max(cy, top + textH / 2 + 2), bottom - textH / 2 - 2);

              context.fillStyle = this._color;
              context.fillText(this._text, x, y);
            });
          },
        }),
      },
    ];
  }
}

interface ChartPanelProps extends Pick<LiveAnalysis, "connectionState" | "lastUpdated"> {
  data: ChartData;
  dashboard?: boolean;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  range: HistoryRange;
  symbol: string;
  precision: number;
  price: number;
  change24h: number;
  pattern: PatternSummary;
  levels: TradeLevel[];
  history: HistoryState;
  onLoadMoreHistory: () => Promise<void>;
  /** Filled with a chart snapshot function so the header can build a share image. */
  captureRef?: MutableRefObject<(() => HTMLCanvasElement | null) | null>;
  /** Runs the image export. Omitted where the panel is only a chart. */
  onDownload?: () => void;
  downloadBusy?: boolean;
  downloadLabel?: string;
}

/**
 * Zone box colours.
 *
 * Green for demand, red for supply — the colours the band carried before it
 * was made grey. Grey read as a dead region and washed the candles inside the
 * box out; a tinted band at low opacity keeps them visible while still saying
 * which side of the market the zone belongs to.
 */
const ZONE_DEMAND_FILL = "#22c55e";
const ZONE_SUPPLY_FILL = "#f43f5e";
const ZONE_LABEL = "#e8e8f0";

/** How many future candles the setup zone extends. */
const ZONE_EXTEND_BARS = 12;

const upColor = "#089981";
const downColor = "#f23645";

/**
 * Chart chrome per theme.
 *
 * The candles keep their colours in both themes because green-up and red-down
 * is a convention traders read faster than any palette. Only the furniture
 * moves: grid lines drawn as translucent white vanish completely on a light
 * background, and axis borders picked for a near-black page turn into heavy
 * bars on a white one.
 */
const CHART_THEME = {
  dark: {
    text: "#9a9aab",
    grid: "rgba(255,255,255,0.045)",
    axis: "#2a2a3d",
  },
  light: {
    text: "#55555f",
    grid: "rgba(20,20,28,0.07)",
    axis: "#d3d3e0",
  },
} as const;

export function ChartPanel({
  data,
  connectionState,
  lastUpdated,
  dashboard = false,
  timeframe,
  onTimeframeChange,
  range,
  symbol,
  precision,
  price,
  change24h,
  pattern,
  levels,
  history,
  onLoadMoreHistory,
  captureRef,
  onDownload,
  downloadBusy,
  downloadLabel,
}: ChartPanelProps) {
  const { canAccess } = usePlan();
  const showTradeLevels = canAccess("entryBreakdown");
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const liveCandlesRef = useRef<Candle[]>([]);
  /** Shape of the series currently uploaded to the chart. */
  const renderedRef = useRef<Candle[] | null>(null);
  const patternSeriesRef = useRef<ISeriesApi<"Line" | "Baseline">[]>([]);
  const zoneLabelPrimitiveRef = useRef<IPanePrimitive<Time> | null>(null);
  const patternMarkersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const priceLineRef = useRef<IPriceLine[]>([]);
  const fittedKeyRef = useRef<string | null>(null);
  const pendingFitKeyRef = useRef<string | null>(null);
  const followLiveRef = useRef(false);
  const visibleRangeRef = useRef<{ from: number; to: number } | null>(null);
  const historyRequestArmedRef = useRef(true);
  const loadMoreHistoryRef = useRef(onLoadMoreHistory);
  const canLoadHistoryRef = useRef(!history.reachedStart && !history.loading);

  useEffect(() => {
    loadMoreHistoryRef.current = onLoadMoreHistory;
    canLoadHistoryRef.current = !history.reachedStart && !history.loading;
  }, [history.reachedStart, history.loading, onLoadMoreHistory]);

  const renderLive = useCallback((candles: Candle[]) => {
    const cs = candleSeriesRef.current;
    if (!cs || candles.length === 0) return;

    const bar = (c: Candle) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    });

    // REST recovery can correct a closed candle without changing series length.
    // Patch those existing bars too; a tail-only shortcut would leave a false
    // wick on screen even though the lifecycle has already read the correction.
    const updates = chartCandleUpdates(renderedRef.current, candles);
    if (updates === null) cs.setData(candles.map(bar));
    else for (const update of updates) cs.update(bar(update.candle), update.historical);
    renderedRef.current = candles;
  }, []);

  const { theme } = useTheme();
  const { t, locale } = useT();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: CHART_THEME.dark.text,
        fontSize: 11 * chartRenderScale(container),
        attributionLogo: true,
      },
      grid: {
        vertLines: { color: CHART_THEME.dark.grid },
        horzLines: { color: CHART_THEME.dark.grid },
      },
      rightPriceScale: {
        borderColor: CHART_THEME.dark.axis,
        scaleMargins: { top: 0.08, bottom: 0.1 },
      },
      timeScale: {
        borderColor: CHART_THEME.dark.axis,
        timeVisible: timeframe !== "1D",
        secondsVisible: false,
        rightOffset: 12,
        fixRightEdge: false,
      },
      crosshair: { mode: CrosshairMode.Normal },
      autoSize: true,
    });

    const candles = chart.addSeries(CandlestickSeries, {
      upColor,
      downColor,
      wickUpColor: upColor,
      wickDownColor: downColor,
      borderVisible: false,
      priceLineColor: "#4f7cff",
      priceLineStyle: 3,
      priceFormat: { type: "price", precision, minMove: 10 ** -precision },
      // Lightweight Charts excludes custom price lines from its candle range.
      // Include only the lines actually drawn for this viewer, and let history
      // scale to its own candles once the latest bar has scrolled out of view.
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original();
        if (!info?.priceRange || !priceLineRef.current.length) return info;
        const latest = liveCandlesRef.current.at(-1);
        const end = chart.timeScale().getVisibleRange()?.to;
        if (!latest || typeof end !== "number" || end < latest.time) return info;
        const prices = priceLineRef.current.map((line) => line.options().price);
        return {
          ...info,
          priceRange: {
            minValue: Math.min(info.priceRange.minValue, ...prices),
            maxValue: Math.max(info.priceRange.maxValue, ...prices),
          },
        };
      },
    });
    candleSeriesRef.current = candles;

    patternMarkersRef.current = createSeriesMarkers(candles, []);

    chartRef.current = chart;

    // The share image needs the rendered chart, and only this component owns
    // the instance. Expose a snapshot function rather than the chart itself.
    //
    // Rendered at the size the export will use it, not at whatever width the
    // reader's window happens to give it. A snapshot of a 440px chart dropped
    // into a 720px frame left a third of the frame empty and blew the bitmap
    // up past its own resolution: the picture looked cropped and soft at once.
    //
    // The visible range is carried across the resize, so the exported chart
    // shows exactly the bars that were on screen. Both resizes happen in one
    // turn, so the browser never paints the intermediate size.
    if (captureRef) {
      captureRef.current = () => {
        const chart = chartRef.current;
        const element = containerRef.current;
        if (!chart) return null;
        const restore = element
          ? { width: element.clientWidth, height: element.clientHeight }
          : null;
        const range = chart.timeScale().getVisibleLogicalRange();
        try {
          // `autoSize` binds the chart to its container through a resize
          // observer, and while it is on a manual resize is ignored outright.
          // Turning it off is what makes the export size take effect at all.
          chart.applyOptions({ autoSize: false });
          chart.resize(EXPORT_CHART_WIDTH, EXPORT_CHART_HEIGHT, true);
          // Carried across so the picture holds the bars that were on screen,
          // not however many the wider frame could fit.
          if (range) chart.timeScale().setVisibleLogicalRange(range);
          return chart.takeScreenshot();
        } finally {
          if (restore && restore.width > 0 && restore.height > 0) {
            chart.resize(restore.width, restore.height, true);
          }
          // Handing the chart back to its container, which snaps it to the
          // real layout even if the measurement above was off.
          chart.applyOptions({ autoSize: true });
          if (range) chart.timeScale().setVisibleLogicalRange(range);
        }
      };
    }

    const onVisibleRange = (range: { from: number; to: number } | null) => {
      if (!range) return;
      visibleRangeRef.current = { from: range.from, to: range.to };
      if (range.from > 20) historyRequestArmedRef.current = true;
      if (range.from < 5 && historyRequestArmedRef.current && canLoadHistoryRef.current) {
        historyRequestArmedRef.current = false;
        void loadMoreHistoryRef.current();
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onVisibleRange);

    // Only the canvas cancels the app's desktop zoom. Keep its density when
    // crossing that breakpoint, without rebuilding the chart or its series.
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onRenderScaleChange = () => {
      const scale = chartRenderScale(container);
      const range = chart.timeScale().getVisibleLogicalRange();
      chart.applyOptions({
        layout: { fontSize: 11 * scale },
        timeScale: { barSpacing: (chart.options().timeScale.timeVisible ? 7 : 8) * scale },
      });
      if (range) chart.timeScale().setVisibleLogicalRange(range);
    };
    desktop.addEventListener("change", onRenderScaleChange);

    return () => {
      desktop.removeEventListener("change", onRenderScaleChange);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onVisibleRange);
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      renderedRef.current = null;
      patternSeriesRef.current = [];
      patternMarkersRef.current = null;
      priceLineRef.current = [];
      visibleRangeRef.current = null;
      if (captureRef) captureRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recolours the chrome instead of rebuilding the chart. Recreating it would
  // re-run setData over every loaded candle, which is the most expensive thing
  // this component does — a theme switch would stall for seconds on a long
  // history. Declared after the creation effect so that on mount the chart
  // already exists and the palette lands before the first painted frame.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const palette = CHART_THEME[theme];
    chart.applyOptions({
      layout: { textColor: palette.text },
      grid: {
        vertLines: { color: palette.grid },
        horzLines: { color: palette.grid },
      },
      rightPriceScale: { borderColor: palette.axis },
      timeScale: { borderColor: palette.axis },
    });
  }, [theme]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const chartLocale = locale === "id" ? "id-ID" : "en-US";
    const { timeFormatter, tickMarkFormatter } = chartTimeFormatters(chartLocale);
    chart.applyOptions({
      localization: { locale: chartLocale, timeFormatter },
      timeScale: { tickMarkFormatter },
    });
  }, [locale]);

  useEffect(() => {
    const chart = chartRef.current;
    const candles = candleSeriesRef.current;
    const container = containerRef.current;
    if (!chart || !candles || !container) return;
    chart.timeScale().applyOptions({
      timeVisible: timeframe !== "1D",
      barSpacing: (timeframe === "1D" ? 8 : 7) * chartRenderScale(container),
      fixLeftEdge: history.reachedStart,
      fixRightEdge: false,
    });
    candles.applyOptions({ priceFormat: { type: "price", precision, minMove: 10 ** -precision } });
  }, [history.reachedStart, precision, timeframe]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const key = `${symbol}|${timeframe}|${range}`;
    const isNewView = key !== fittedKeyRef.current;
    followLiveRef.current = false;

    // Keep the user's scroll position across live updates. Only re-fit when the
    // symbol or timeframe changes; otherwise restore the saved visible range —
    // or follow the newest bar when the user is already at the right edge.
    const savedRange = visibleRangeRef.current;
    const prevLen = liveCandlesRef.current.length;
    const previousFirstTime = liveCandlesRef.current[0]?.time;
    const prependedBars = previousFirstTime === undefined
      ? 0
      : Math.max(0, data.candles.findIndex((candle) => candle.time === previousFirstTime));

    // A different market is a different series, so force a full upload rather
    // than letting the tail-update shortcut compare against the old view.
    if (isNewView) renderedRef.current = null;

    liveCandlesRef.current = data.candles;
    renderLive(data.candles);

    if (isNewView) {
      // Defer viewport sizing to the zone effect (it runs after the candles
      // and knows how far the future-extended setup zone reaches). Just mark
      // this view as pending.
      pendingFitKeyRef.current = key;
      fittedKeyRef.current = key;

      // A fixed recent-price range hides historical candles when panning.
      // Reset it only for a new view, preserving deliberate vertical zooms.
      chart.priceScale("right").applyOptions({ autoScale: true });
      return;
    }

    if (!savedRange) return;
    const atRightEdge = savedRange.to >= prevLen - 1 - 0.5;
    if (atRightEdge && data.candles.length > prevLen) {
      followLiveRef.current = true;
    } else {
      chart.timeScale().setVisibleLogicalRange({
        from: savedRange.from + prependedBars,
        to: savedRange.to + prependedBars,
      });
    }
  }, [data, range, renderLive, symbol, timeframe]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const overlayRange = chart.timeScale().getVisibleLogicalRange();
    for (const s of patternSeriesRef.current) chart.removeSeries(s);
    patternSeriesRef.current = [];
    if (zoneLabelPrimitiveRef.current) {
      chart.panes()[0]?.detachPrimitive(zoneLabelPrimitiveRef.current);
      zoneLabelPrimitiveRef.current = null;
    }

    const zones = pattern.shape?.zones ?? [];
    const setup = pattern.shape?.setup;
    const markers: SeriesMarker<Time>[] = [];
    const isSetupZone = (z: { id: string }) => setup?.zoneId === z.id;

    // Only the setup (limit-order reference) zone is drawn — non-reference
    // zones are hidden so the chart stays focused on the actionable area.
    for (const zone of zones) {
      if (!isSetupZone(zone)) continue;
      const isDemand = zone.type === "demand";
      const color = isDemand ? ZONE_DEMAND_FILL : ZONE_SUPPLY_FILL;

      // Broken zones: no fill, only a faint dashed outline.
      if (zone.strength === "broken") {
        markers.push({
          time: (data.candles.findIndex((c) => c.time === zone.baseTime) >= 0
            ? data.candles[Math.max(0, data.candles.findIndex((c) => c.time === zone.baseTime))].time
            : data.candles[0].time) as UTCTimestamp,
          position: "aboveBar",
          shape: "circle",
          color,
          size: 1,
          text: `${isDemand ? "DEMAND" : "SUPPLY"} BROKEN`,
        });
        continue;
      }

      const baseIdx = data.candles.findIndex((c) => c.time === zone.baseTime);
      const fromIdx = baseIdx >= 0 ? Math.max(0, baseIdx - 2) : 0;
      const fromTime = data.candles[fromIdx].time as UTCTimestamp;

      // Keep the setup zone close to live price so the chart does not reserve
      // a large, empty future area. One data point per bar (including future
      // bars) ensures the time scale owns the complete zone range.
      // time scale actually owns those bars and the band visibly stretches.
      const lastTime = data.candles[data.candles.length - 1].time;
      const toTime = (lastTime + TIMEFRAME_SECONDS[timeframe] * ZONE_EXTEND_BARS) as UTCTimestamp;
      if (toTime <= fromTime) continue;

      const barData: { time: UTCTimestamp; value: number }[] = [];
      for (let t = Number(fromTime); t <= Number(toTime); t += TIMEFRAME_SECONDS[timeframe]) {
        barData.push({ time: t as UTCTimestamp, value: zone.top });
      }
      const bottomData = barData.map((p) => ({ time: p.time, value: zone.bottom }));

      // Horizontal band between [zone.bottom, zone.top] using BaselineSeries:
      // the baseline sits at zone.bottom and the line data at zone.top, so the
      // fill is bounded by the PRICE range, not the chart height.
      const opacity = zone.strength === "fresh" ? "59" : "33"; // 0.35 vs 0.20
      const band = chart.addSeries(BaselineSeries, {
        baseValue: { type: "price", price: zone.bottom },
        lineVisible: false,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        topLineColor: color,
        topFillColor1: `${color}${opacity}`,
        topFillColor2: `${color}${opacity}`,
        bottomLineColor: "transparent",
        bottomFillColor1: "rgba(0,0,0,0)",
        bottomFillColor2: "rgba(0,0,0,0)",
      });
      band.setData(barData);
      patternSeriesRef.current.push(band);

      // Label text centered inside the zone box (both horizontally and
      // vertically), clamped so the full text stays inside the zone. Drawn via
      // a chart-level pane primitive so it renders on top and over the future.
      const label = new ZoneLabelPrimitive(
        `${isDemand ? "DEMAND" : "SUPPLY"} ${zone.strength.toUpperCase()}`,
        ZONE_LABEL,
        fromTime,
        toTime,
        zone.top,
        zone.bottom,
      );
      label.setPriceSeries(candleSeriesRef.current!);
      zoneLabelPrimitiveRef.current = label;
      chart.panes()[0]?.attachPrimitive(label);

      // Thin top/bottom edges so the zone boundary is visible.
      const topEdge = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1 as LineWidth,
        lineStyle: LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      topEdge.setData(barData);
      patternSeriesRef.current.push(topEdge);

      const bottomEdge = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1 as LineWidth,
        lineStyle: LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      bottomEdge.setData(bottomData);
      patternSeriesRef.current.push(bottomEdge);
    }

    patternMarkersRef.current?.setMarkers(markers);

    // After all series (including the future-extended setup zone) are drawn,
    // size the viewport once per symbol/timeframe so the extended zone is
    // actually visible on screen.
    if (pendingFitKeyRef.current) {
      pendingFitKeyRef.current = null;
      const lastIdx = data.candles.length - 1;
      const visibleLen = Math.round(chart.timeScale().width() / chart.options().timeScale.barSpacing);
      const from = Math.max(0, lastIdx - Math.round(visibleLen * 0.82));
      chart.timeScale().setVisibleLogicalRange({ from, to: lastIdx + ZONE_EXTEND_BARS });
    } else if (followLiveRef.current) {
      followLiveRef.current = false;
      // Start the animation after overlay mutations, which can cancel it.
      chart.timeScale().scrollToRealTime();
    } else if (overlayRange) {
      // Removing future zone points temporarily shifts the shared time scale.
      chart.timeScale().setVisibleLogicalRange(overlayRange);
    }
  }, [data, pattern, timeframe]);

  useEffect(() => {
    const cs = candleSeriesRef.current;
    if (!cs) return;
    for (const pl of priceLineRef.current) cs.removePriceLine(pl);
    priceLineRef.current = [];
    if (!showTradeLevels) return;

    for (const level of levels) {
      const color = level.id === "sl" ? "#f43f5e" : level.id === "entry" ? "#4f7cff" : "#22c55e";
      priceLineRef.current.push(
        cs.createPriceLine({
          price: level.price,
          color,
          lineWidth: 1,
          lineStyle: level.id === "entry" ? LineStyle.Solid : LineStyle.Dashed,
          axisLabelVisible: true,
          title: level.label,
        }),
      );
    }
  }, [levels, showTradeLevels]);

  // A fresh quote can arrive before the chart repaints the next candle.
  const latest = data.candles.at(-1);
  const observedAt = lastUpdated ? Date.parse(lastUpdated) / 1000 : NaN;
  const live = (connectionState === "live" || connectionState === "polling")
    && Number.isFinite(price) && price > 0 && latest && latest.close > 0
    && latest.time <= observedAt && observedAt < latest.time + TIMEFRAME_SECONDS[timeframe];

  // The routine hints were removed from the footer for a cleaner chart. Only
  // the truncated state still has something the reader must act on: history
  // stops short of what the range asked for, and scrolling loads more.
  const truncationNotice =
    !history.loading && !history.reachedStart && history.truncated
      ? t("chart.loadLimit")
      : null;

  return (
    <div className="cs-card flex min-w-0 flex-col overflow-hidden">
      <div className={`flex flex-wrap items-center justify-between gap-3 px-4 ${dashboard ? "py-4" : "py-3.5"}`}>
        <div className="flex flex-wrap items-center gap-2.5">
          <CoinIcon symbol={symbol} size={dashboard ? 34 : 28} />
          <span className={`${dashboard ? "text-[17px]" : "text-[15px]"} font-bold`}>{symbol}</span>
          <span className={`${dashboard ? "text-[17px]" : "text-[15px]"} font-semibold tabular-nums`}>
            ${formatPrice(price || (data.candles.at(-1)?.close ?? 0), precision)}
          </span>
          <span className={`${dashboard ? "text-[13px]" : "text-xs"} font-semibold ${change24h >= 0 ? "text-positive" : "text-negative"}`}>
            {change24h >= 0 ? "+" : ""}
            {change24h.toFixed(2)}%
          </span>
          {!dashboard && live && (
            <span className="inline-flex items-center gap-1 rounded-full border border-positive/30 bg-positive/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-positive">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-positive opacity-60" />
                <span className="relative inline-flex size-1.5 rounded-full bg-positive" />
              </span>
              Live
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {/* The design keeps the export beside the interval switch rather
              than in a header row of its own, which is what lets the panel
              carry the pair's identity on its own line. */}
          {onDownload && !dashboard && (
            <button
              type="button"
              onClick={onDownload}
              disabled={downloadBusy}
              title={t("chart.downloadTitle")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-3 px-3 py-1.5 text-[11.5px] font-semibold text-muted transition-colors hover:border-border-strong hover:text-foreground disabled:opacity-60"
            >
              <Download className="size-3.5" />
              {downloadLabel}
            </button>
          )}
          <div
            className="flex items-center gap-0.5 rounded-lg border border-border bg-background p-0.5"
            role="group"
            aria-label={t("chart.intervalGroup")}
          >
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                aria-pressed={timeframe === tf}
                className={`rounded-md px-3 py-1.5 text-[11.5px] font-semibold transition-[background-color,color,transform,box-shadow] duration-200 active:scale-95 ${
                  timeframe === tf
                    ? "bg-accent-blue text-white shadow-[0_4px_14px_rgb(77_117_255_/_28%)]"
                    : "text-muted-2 hover:text-foreground"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>


        </div>
      </div>

      <div className="relative h-[420px] w-full">
        <div ref={containerRef} className={styles.canvas} />
        {truncationNotice && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-border bg-surface/90 px-3 py-1 text-[10px] font-medium text-muted-2 shadow-sm backdrop-blur">
            {truncationNotice}
          </div>
        )}
        {history.loading && history.progress && history.progress.totalPages > 1 && (
          <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-border bg-surface/90 px-3 py-1 text-[10px] font-semibold text-muted shadow-sm backdrop-blur">
            {t("chart.loadingHistory", {
              page: history.progress.loadedPages,
              total: history.progress.totalPages,
              candles: history.progress.candles.toLocaleString(locale === "id" ? "id-ID" : "en-US"),
            })}
          </div>
        )}
      </div>
    </div>
  );
}
