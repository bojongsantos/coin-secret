import { Lock, Telescope } from "lucide-react";
import type { Translate } from "@/presentation/hooks/use-translate";

export const UPCOMING_NAV = [
  { id: "alpha", label: "nav.alphaReport", icon: Telescope },
  { id: "unlock", label: "nav.tokenUnlock", icon: Lock },
] as const;

export function UpcomingNavItem({ item, mode, t }: {
  item: (typeof UPCOMING_NAV)[number];
  mode: "expanded" | "collapsed" | "mobile";
  t: Translate;
}) {
  const label = t(item.label);
  const status = t("nav.comingSoon");
  const collapsed = mode === "collapsed";
  const mobile = mode === "mobile";
  const layout = collapsed
    ? "justify-center rounded-lg py-3"
    : mobile
      ? "col-span-2 rounded-xl border border-border px-3 py-2.5 text-[13px]"
      : "rounded-lg py-1.5 pl-3.5 pr-2.5 text-sm";

  return (
    <button
      type="button"
      disabled
      title={collapsed ? `${label} · ${status}` : undefined}
      className={`flex w-full items-center gap-2.5 text-left font-medium text-muted-2 ${layout}`}
    >
      <item.icon aria-hidden className={mobile ? "size-4" : "size-5"} strokeWidth={1.75} />
      <span className={collapsed ? "sr-only" : mobile ? "flex flex-1 flex-wrap items-center justify-between gap-1" : "block"}>
        <span className="block">{label}</span>
        <span className="block text-[11px] font-semibold leading-4 text-accent-2">{status}</span>
      </span>
    </button>
  );
}
