"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutGrid, CandlestickChart, Newspaper, CreditCard, UserCog, Crown, Layers3,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { usePlan } from "@/presentation/features/access/plan-provider";
import { useSidebarState } from "@/presentation/hooks/use-ui-preference";
import { useT } from "@/presentation/hooks/use-translate";
import { UPCOMING_NAV, UpcomingNavItem } from "@/presentation/layout/upcoming-nav";
import { BrandLockup, BrandMark, BRAND_NAME } from "@/presentation/ui/brand-logo";
import type { MessageKey } from "@/shared/i18n/messages";
import { toggledSidebar } from "@/shared/lib/ui-preferences";

interface NavItem {
  id: string;
  label: MessageKey;
  href: string;
  icon: typeof LayoutGrid;
}

const NAV_ITEMS: (NavItem | (typeof UPCOMING_NAV)[number])[] = [
  { id: "dashboard", label: "nav.dashboard", href: "/dashboard", icon: LayoutGrid },
  { id: "signals", label: "nav.signals", href: "/signals", icon: CandlestickChart },
  ...UPCOMING_NAV,
  { id: "news", label: "nav.news", href: "/news", icon: Newspaper },
  { id: "pricing", label: "nav.pricing", href: "/pricing", icon: CreditCard },
  { id: "account", label: "nav.account", href: "/account", icon: UserCog },
];

/**
 * The app's left rail.
 *
 * A floating panel rather than a full-height column: it is inset on every side,
 * which is what lets the page's own background show around it. Fixed, so the
 * document itself is what scrolls — the previous shell scrolled inside a nested
 * `<main>`, and in a nested scroller every smooth scroll in the app was a
 * silent no-op.
 */
export function AppSidebar() {
  const pathname = usePathname();
  const { plan, authenticated } = usePlan();
  const { sidebar, setSidebar } = useSidebarState();
  const { t } = useT();

  const collapsed = sidebar === "collapsed";
  const pro = plan === "premium";
  const PlanIcon = pro ? Crown : Layers3;

  return (
    <aside
      className="cs-sidebar fixed z-30 hidden transition-[width] duration-[220ms] ease-[cubic-bezier(0.22,0.61,0.36,1)] lg:block"
      style={{ width: collapsed ? "var(--rail-collapsed)" : "var(--rail-expanded)" }}
    >
      <div className="cs-panel cs-sidebar-panel flex h-full flex-col overflow-y-auto overflow-x-hidden">
        <div className={`flex h-20 shrink-0 items-center ${collapsed ? "justify-center px-2" : "px-5"}`}>
          <Link href="/dashboard" aria-label={t("nav.dashboardHome", { brand: BRAND_NAME })}>
            {collapsed ? <BrandMark size={26} /> : <BrandLockup height={24} />}
          </Link>
        </div>

        <nav aria-label={t("nav.primary")} className={`grow space-y-1.5 pb-5 ${collapsed ? "px-2" : "px-4"}`}>
          {NAV_ITEMS.map((item) => {
            if (!("href" in item)) {
              return <UpcomingNavItem key={item.id} item={item} mode={collapsed ? "collapsed" : "expanded"} t={t} />;
            }
            if (item.id === "account" && !authenticated) return null;
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            const label = t(item.label);
            const body = (
              <>
                {/* The accent bar is what makes the current page readable at a
                    glance; a tinted background alone is too quiet on this
                    palette. */}
                <span
                  aria-hidden
                  className={`absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full transition-colors ${
                    active ? "bg-accent-blue" : "bg-transparent"
                  }`}
                />
                <item.icon aria-hidden className="size-5 shrink-0" strokeWidth={active ? 2.15 : 1.75} />
                {!collapsed && <span className="flex-1 text-left">{label}</span>}
              </>
            );
            const className = `group relative flex w-full items-center rounded-lg text-sm transition-colors ${
              collapsed ? "justify-center px-0 py-3" : "gap-2.5 py-3 pl-3.5 pr-2.5"
            } ${
              active
                ? "bg-accent-blue/15 font-bold text-accent-2"
                : "font-medium text-muted hover:bg-surface-3/60 hover:text-foreground"
            }`;

            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={collapsed ? label : undefined}
                className={className}
              >
                {body}
                {collapsed && <span className="sr-only">{label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className={`shrink-0 space-y-3 pb-5 ${collapsed ? "px-2" : "px-4"}`}>
          <button
            type="button"
            onClick={() => setSidebar(toggledSidebar(sidebar))}
            aria-expanded={!collapsed}
            aria-label={t(collapsed ? "nav.openSidebar" : "nav.closeSidebar")}
            title={t(collapsed ? "nav.openSidebar" : "nav.closeSidebar")}
            className={`flex w-full items-center rounded-xl border border-border bg-surface-3/60 text-[12.5px] font-semibold text-muted transition-colors hover:border-border-strong hover:text-foreground ${
              collapsed ? "justify-center py-2.5" : "gap-2.5 px-3.5 py-2.5"
            }`}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            {!collapsed && t("nav.closeSidebar")}
          </button>

          {collapsed ? (
            <Link href={pro ? "/account" : "/pricing"} aria-label={t(pro ? "sidebar.proTitle" : "sidebar.freeTitle")} title={t(pro ? "sidebar.proTitle" : "sidebar.freeTitle")}
              className="flex h-11 items-center justify-center rounded-xl bg-accent-blue/10 text-accent-2 hover:bg-accent-blue/20">
              <PlanIcon className="size-5" />
            </Link>
          ) : (
            <div className={`rounded-xl border p-3.5 ${pro ? "border-accent-blue/40 bg-accent-blue/10" : "border-border bg-surface"}`}>
              <p className="flex items-center gap-2 text-sm font-bold">
                <span className="inline-flex size-8 items-center justify-center rounded-lg bg-accent-blue/15 text-accent-2"><PlanIcon className="size-[18px]" /></span>
                {t(pro ? "sidebar.proTitle" : "sidebar.freeTitle")}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {t(pro ? "sidebar.proBody" : authenticated ? "sidebar.freeBody" : "sidebar.guestBody")}
              </p>
              {!pro && (
                <Link
                  href={authenticated ? "/pricing" : `/login?next=${encodeURIComponent(pathname)}`}
                  className="mt-3 block rounded-lg cs-primary px-3 py-2.5 text-center text-[13px] font-bold text-white transition-opacity hover:opacity-90"
                >
                  {t(authenticated ? "common.unlockPro" : "account.signIn")}
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
