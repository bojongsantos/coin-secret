"use client";

import { useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { CoinIcon } from "@/presentation/ui/coin-icon";
import { useT } from "@/presentation/hooks/use-translate";

// Deliberately illustrated candles in chart coordinates. The landing page never
// needs to fetch a public signal or preserve a quote that might become stale.
const PATH = [
  74, 68, 70, 61, 57, 62, 53, 36, 43, 38, 30, 34, 44,
  40, 49, 53, 50, 61, 68, 62, 66, 58, 48, 52, 43, 31,
  28, 34, 30, 42, 48, 44, 53, 62, 64, 58, 61, 49, 44,
  46, 36, 31, 35, 28,
];
const LEVELS = [
  { id: "entry", label: "Entry", price: { long: "64,000", short: "64,000" }, y: 64, color: "#94b8ff" },
  { id: "target1", label: "TP1", price: { long: "65,000", short: "63,000" }, y: 40, color: "#49e2b8" },
  { id: "target2", label: "TP2", price: { long: "66,000", short: "62,000" }, y: 16, color: "#49e2b8" },
  { id: "stop", label: "SL", price: { long: "63,000", short: "65,000" }, y: 88, color: "#ff889b" },
] as const;
type Level = typeof LEVELS[number]["id"];

export function SetupPreview() {
  const { t } = useT();
  const [direction, setDirection] = useState<"long" | "short">("long");
  const [selected, setSelected] = useState<Level>("entry");
  const y = (point: number) => direction === "long" ? point : 100 - point;

  return (
    <div className="min-w-0 rounded-2xl border border-white/15 bg-[#0b1223]/95 shadow-[0_24px_88px_-25px_rgba(53,105,255,0.36)]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5 sm:py-4">
        <div className="flex items-center gap-2">
          <CoinIcon symbol="BTCUSDT" size={30} />
          <div>
            <p className="text-sm font-bold sm:text-base">BTC<span className="text-slate-400">/USDT</span></p>
            <p className="text-xs text-slate-300">{t("landing.preview")} · 15m</p>
          </div>
        </div>
        <div role="group" aria-label={t("landing.direction")} className="flex rounded-xl border border-white/10 bg-black/25 p-1">
          {(["long", "short"] as const).map(value => {
            const Icon = value === "long" ? TrendingUp : TrendingDown;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={direction === value}
                onClick={() => setDirection(value)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-slate-300 transition-colors hover:text-white sm:px-3 ${
                  value === "long"
                    ? "aria-pressed:bg-emerald-400/15 aria-pressed:text-emerald-300"
                    : "aria-pressed:bg-rose-400/15 aria-pressed:text-rose-300"
                }`}
              >
                <Icon className="hidden size-4 min-[370px]:block" aria-hidden />
                {t(`direction.${value}`)}
              </button>
            );
          })}
        </div>
      </div>
      <div
        aria-hidden
        className="relative h-[clamp(10rem,45vw,15rem)] border-y border-white/10 bg-[#080e1d] lg:h-[clamp(14rem,20vw,18rem)]"
      >
        <svg key={direction} className="size-full animate-fade" viewBox="0 0 500 100" preserveAspectRatio="none">
          <path d="M0 20H500 M0 40H500 M0 60H500 M0 80H500 M80 0V100 M160 0V100 M240 0V100 M320 0V100 M400 0V100 M480 0V100"
            stroke="white" strokeOpacity=".065" vectorEffect="non-scaling-stroke" />
          <rect x="163" y={direction === "long" ? 64 : 22} width="337" height="14" fill="#577fff" opacity=".14" />
          {PATH.slice(1).map((point, i) => {
            const open = y(PATH[i]);
            const close = y(point);
            const x = 8 + i * 9;
            const top = Math.min(open, close);
            const bottom = Math.max(open, close);
            const color = close < open ? "#35d5ae" : "#fa6c8a";
            return (
              <g key={i}>
                <line x1={x} x2={x} y1={top - 2 - i % 4} y2={bottom + 2 + i % 3} stroke={color} vectorEffect="non-scaling-stroke" />
                <rect x={x - 3} y={top} width="6" height={bottom - top} rx=".5" fill={color} />
              </g>
            );
          })}
        </svg>
        {LEVELS.map(({ id, label, color, y: point }) => (
          <span
            key={id}
            style={{ top: `${y(point)}%`, color }}
            className={`absolute inset-x-0 transition-[top,opacity] duration-300 ${
              selected === id ? "border-t" : "border-t border-dashed opacity-70"
            }`}
          >
            <span className="absolute right-1.5 top-0 -translate-y-1/2 rounded-md border border-current/25 bg-[#0b1428] px-1.5 py-0.5 text-xs font-bold sm:right-3 sm:px-2.5">
              {label}
            </span>
          </span>
        ))}
      </div>
      <div role="group" aria-label={t("landing.levels")} className="grid grid-cols-4 gap-1.5 px-3 pt-3 sm:gap-2 sm:px-5 sm:pt-4">
        {LEVELS.map(({ id, label, price, color }) => (
          <button
            key={id}
            type="button"
            aria-pressed={selected === id}
            onClick={() => setSelected(id)}
            style={{ borderColor: selected === id ? color : undefined }}
            className="min-w-0 rounded-lg border border-white/10 py-2 text-center transition-colors hover:bg-white/5 aria-pressed:bg-white/5"
          >
            <span style={{ color }} className="block text-xs font-semibold">{label}</span>
            <span className="text-sm font-bold tabular-nums sm:text-base">{price[direction]}</span>
          </button>
        ))}
      </div>
      <p aria-live="polite" className="px-3 py-3 text-center text-[13px] leading-5 text-slate-300 sm:px-5 sm:py-4">
        {t(`landing.${selected}Hint`)}
      </p>
    </div>
  );
}
