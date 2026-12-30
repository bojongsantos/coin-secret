import { arcPath, GAUGE_CX, GAUGE_CY, GAUGE_R, pointAt } from "@/shared/lib/gauge-geometry";

interface GaugeProps {
  score: number;
  label?: string;
  width?: number;
}

const bands = ["var(--color-negative)", "var(--color-warning)", "var(--color-muted-2)", "#8bc748", "var(--color-positive)"];

export function Gauge({ score, label, width = 230 }: GaugeProps) {
  const value = Math.min(100, Math.max(0, score));
  return (
    <div className="flex w-full flex-col items-center" style={{ maxWidth: width }}>
      <svg viewBox="0 10 200 104" className="block h-auto w-full" aria-hidden="true">
        {bands.map((color, i) => (
          <path key={color} d={arcPath(i * 20 + 1, i * 20 + 19, GAUGE_R)}
            stroke={color} strokeWidth={10} fill="none" />
        ))}
        {Array.from({ length: 21 }, (_, i) => {
          const a = pointAt(i * 5, GAUGE_R - 11);
          const b = pointAt(i * 5, GAUGE_R - (i % 4 === 0 ? 18 : 14));
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            stroke="var(--color-muted)" strokeWidth={1.25} opacity={i % 4 === 0 ? 1 : 0.48} />;
        })}
        <g style={{ transformOrigin: `${GAUGE_CX}px ${GAUGE_CY}px`, transform: `rotate(${value * 1.8}deg)` }}
          className="motion-safe:transition-transform motion-safe:duration-500">
          <path d="M 42 104 L 100 101 L 100 107 Z" fill="var(--color-foreground)" />
          <circle cx={GAUGE_CX} cy={GAUGE_CY} r={5.5} fill="var(--color-foreground)" />
          <circle cx={GAUGE_CX} cy={GAUGE_CY} r={2.5} fill="var(--color-background)" />
        </g>
      </svg>
      <span className="mt-2 font-display text-4xl leading-none font-bold tabular-nums">{value}</span>
      <span className="mt-1 text-sm font-semibold text-muted">{label}</span>
    </div>
  );
}
