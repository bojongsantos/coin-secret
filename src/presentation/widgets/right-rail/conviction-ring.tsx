"use client";

import { useId } from "react";

export function ConvictionRing({ score }: { score: number }) {
  const gradient = useId();
  const value = Math.max(0, Math.min(100, score));
  return (
    <div className="relative mx-auto aspect-square w-[148px] max-w-full">
      <svg aria-hidden className="size-full" viewBox="0 0 160 160" fill="none" strokeWidth={12}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="var(--color-accent-2)" />
            <stop offset="1" stopColor="var(--color-accent-blue)" />
          </linearGradient>
        </defs>
        <circle cx={80} cy={80} r={70} stroke="var(--color-surface-3)" />
        <circle cx={80} cy={80} r={70} stroke={`url(#${gradient})`}
          pathLength={100} strokeDasharray="100 100" strokeDashoffset={100 - value}
          transform="rotate(-90 80 80)" className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-500" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-4xl font-bold leading-none tabular-nums">{Math.round(value)}</span>
        <span className="mt-1 text-xs font-medium leading-none text-muted">/ 100</span>
      </div>
    </div>
  );
}
