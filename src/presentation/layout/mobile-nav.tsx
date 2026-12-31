"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CandlestickChart,
  CreditCard,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  Newspaper,
  Layers3,
  Crown,
  UserCog,
  X,
} from "lucide-react";
import { usePlan } from "@/presentation/features/access/plan-provider";
import { useT } from "@/presentation/hooks/use-translate";
import { UPCOMING_NAV, UpcomingNavItem } from "@/presentation/layout/upcoming-nav";
import type { MessageKey } from "@/shared/i18n/messages";

interface Item {
  href: string;
  label: MessageKey;
  icon: typeof LayoutGrid;
}

/** Destinations that earn a permanent slot on a phone-width bar. */
const PRIMARY: Item[] = [
  { href: "/dashboard", label: "nav.dashboard", icon: LayoutGrid },
  { href: "/signals", label: "nav.signals", icon: CandlestickChart },
  { href: "/news", label: "nav.news", icon: Newspaper },
];

/** Everything else, reachable through the overflow sheet. */
const SECONDARY: Item[] = [
  { href: "/pricing", label: "nav.pricing", icon: CreditCard },
  { href: "/account", label: "nav.account", icon: UserCog },
];

/**
 * Phone navigation: a fixed bottom bar, plus a sheet for the rest.
 *
 * Controlled by the shell so the top bar's menu button and this bar's own
 * "More" open the same sheet rather than two that can disagree.
 */
export function MobileNav({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const { canAccess, plan } = usePlan();
  const pro = plan === "premium";
  const PlanIcon = pro ? Crown : Layers3;
  const { t } = useT();

  // The sheet is a navigation overlay, so it must not survive a route change.
  // Closed while rendering the new route, so it never flashes over the page.
  const sheet = useRef<HTMLDialogElement>(null);
  const [trackedPath, setTrackedPath] = useState(pathname);
  if (pathname !== trackedPath) {
    setTrackedPath(pathname);
    if (open) onOpenChange(false);
  }

  useEffect(() => {
    const dialog = sheet.current;
    if (!open || !dialog) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const dismiss = () => onOpenChange(false);
    dialog.showModal();
    desktop.addEventListener("change", dismiss);
    return () => {
      dialog.close();
      desktop.removeEventListener("change", dismiss);
    };
  }, [open, onOpenChange]);

  const isActive = (href: string) => pathname.startsWith(href);

  return (
    <>
      {open && (
        <dialog
          ref={sheet}
          onCancel={() => onOpenChange(false)}
          onClick={(event) => { if (event.target === event.currentTarget) onOpenChange(false); }}
          aria-label={t("nav.moreMenu")}
          className="animate-sheet fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none rounded-t-2xl border-t border-border bg-surface text-foreground backdrop:bg-background/75 backdrop:backdrop-blur-sm"
        >
          <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mb-2 flex items-center justify-between px-1">
              <p className="flex items-center gap-2 text-sm font-bold"><PlanIcon className="size-5 text-accent-2" />{t(pro ? "sidebar.proTitle" : "sidebar.freeTitle")}</p>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label={t("nav.closeMenu")}
                className="rounded-lg border border-border p-3 text-muted-2 transition-colors hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SECONDARY.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => onOpenChange(false)}
                    className={`flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-[13px] font-medium transition-colors ${
                      isActive(item.href)
                        ? "bg-accent-blue/10 text-foreground"
                        : "text-muted hover:bg-surface-3 hover:text-foreground"
                    }`}
                  >
                    <item.icon className="size-4 text-muted-2" />
                    {t(item.label)}
                  </Link>
              ))}
              {UPCOMING_NAV.map((item) => (
                <UpcomingNavItem key={item.id} item={item} mode="mobile" t={t} />
              ))}
            </div>
          </div>
        </dialog>
      )}

      <nav
        aria-label={t("nav.primary")}
        className="fixed inset-x-0 bottom-0 z-50 grid h-[calc(4rem+env(safe-area-inset-bottom))] grid-cols-4 pb-[env(safe-area-inset-bottom)] border-t border-border bg-surface/95 backdrop-blur lg:hidden"
      >
        {PRIMARY.map((item) => {
          const active = isActive(item.href);
          const locked = item.href === "/signals" && !canAccess("signals");
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                active ? "bg-accent-blue/10 text-accent-2" : "text-muted"
              }`}
            >
              <item.icon className="size-5" />
              {t(item.label)}
              {locked && <Lock className="absolute right-1/2 top-2.5 size-2.5 translate-x-5 text-warning" />}
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          aria-label={t("nav.moreMenu")}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            open || SECONDARY.some((item) => isActive(item.href)) ? "bg-accent-blue/10 text-accent-2" : "text-muted"
          }`}
        >
          <MoreHorizontal className="size-5" />
          {t("nav.more")}
        </button>
      </nav>
    </>
  );
}
