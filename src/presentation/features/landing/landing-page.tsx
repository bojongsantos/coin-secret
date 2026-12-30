"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, ChartCandlestick, LayoutDashboard, Mail, Newspaper, Send } from "lucide-react";
import { PublicLinks } from "@/presentation/features/legal/public-links";
import { PlanChooser, freeActionClass, proActionClass } from "@/presentation/features/pricing/period-options";
import { type BillingPeriod, type BillingQuote, formatMoney } from "@/core/domain/billing/plans";
import { useT, type Translate } from "@/presentation/hooks/use-translate";
import { BrandLockup } from "@/presentation/ui/brand-logo";
import { LanguageToggle } from "@/presentation/ui/language-toggle";
import { Reveal } from "@/presentation/ui/reveal";
import { SetupPreview } from "./setup-preview";
import styles from "./landing-page.module.css";

/** X, formerly Twitter — lucide has no mark for it. */
function XMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M18.9 2.5h3.4l-7.4 8.5 8.7 11.5h-6.8l-5.3-7-6.1 7H1.9l7.9-9.1L1.5 2.5h7l4.8 6.4 5.6-6.4Zm-1.2 18h1.9L7.4 4.4H5.4l12.3 16.1Z" />
    </svg>
  );
}

function InstagramMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

const SOCIALS = [
  { id: "x", href: "https://x.com/coinsecrethq", Icon: XMark, label: "X" },
  { id: "instagram", href: "https://www.instagram.com/coinsecrethq/", Icon: InstagramMark, label: "Instagram" },
  { id: "telegram", href: "https://t.me/CoinSecretHQ", Icon: Send, label: "Telegram" },
  { id: "email", href: "mailto:admin.coinsecret@gmail.com", Icon: Mail, label: "Email" },
] as const;

const FEATURES = [
  { href: "/dashboard", Icon: LayoutDashboard, title: "nav.dashboard", body: "landing.dashboardBody" },
  { href: "/signals", Icon: ChartCandlestick, title: "nav.signals", body: "landing.feature.signalsBody" },
  { href: "/news", Icon: Newspaper, title: "nav.news", body: "landing.feature.newsBody" },
] as const;

function Socials({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      {SOCIALS.map(({ id, href, Icon, label }) => (
        <a
          key={id}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          className="inline-flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-white"
        >
          <Icon className="size-[18px]" />
        </a>
      ))}
    </div>
  );
}

function Hero({ t }: { t: Translate }) {
  return (
    <section className="relative flex min-h-[calc(100dvh-var(--landing-bar))] flex-col justify-center overflow-hidden">
      <video
        aria-hidden="true"
        className={`${styles.heroVideo} pointer-events-none absolute inset-0 size-full object-cover`}
        autoPlay
        loop
        muted
        playsInline
        poster="/media/landing-hero-bg-poster.jpg"
        preload="auto"
      >
        <source
          src="/media/landing-hero-bg.mp4"
          type="video/mp4"
          media="(prefers-reduced-motion: no-preference)"
        />
      </video>
      <div aria-hidden className={styles.heroLight} />
      <div className="relative mx-auto grid w-full max-w-7xl items-center gap-8 px-4 py-9 sm:max-w-2xl sm:px-8 sm:py-14 lg:max-w-7xl lg:grid-cols-[1fr_1.13fr] lg:gap-12 lg:px-10">
        <Reveal stagger className="min-w-0 text-center lg:text-left">
          <h1 className="text-[clamp(2rem,9.7vw,3.5rem)] leading-[1.06] font-bold tracking-[-0.055em] lg:text-[clamp(3rem,4.8vw,4.25rem)]">
            {t("landing.heroA")}
            <br />
            <span className={styles.highlight}>{t("landing.heroB")}</span>
          </h1>
          <p className="mx-auto mt-4 max-w-[29rem] text-pretty text-[15px] leading-relaxed text-slate-300 sm:mt-5 sm:text-lg lg:mx-0">
            {t("landing.subhead")}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 sm:mt-8 sm:gap-4 lg:justify-start">
            <Link href="/dashboard" className={`${styles.launch} group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold sm:px-6 sm:text-base`}>
              {t("landing.launchApp")}
              <ArrowRight aria-hidden className="size-4 transition-transform motion-safe:group-hover:translate-x-1" />
            </Link>
            <a href="#about" className="group inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-200 transition-colors hover:text-white sm:text-base">
              {t("landing.howItWorks")}
              <ArrowDown aria-hidden className="size-4 transition-transform motion-safe:group-hover:translate-y-1" />
            </a>
          </div>
        </Reveal>
        <Reveal step={2}>
          <SetupPreview />
        </Reveal>
      </div>
    </section>
  );
}

function About({ t }: { t: Translate }) {
  return (
    <section id="about" className="mx-auto max-w-7xl scroll-mt-6 px-4 pt-14 sm:px-8 sm:pt-20 lg:px-10">
      <h2 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">{t("landing.howItWorks")}</h2>
      <Reveal stagger className="mt-6 grid gap-3 md:grid-cols-3">
        {FEATURES.map(({ href, Icon, title, body }) => (
          <Link
            key={href}
            href={href}
            className="group rounded-2xl border border-border bg-surface p-5 transition-colors hover:border-accent-blue/60 hover:bg-surface-2 sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="grid size-10 place-items-center rounded-xl bg-accent-blue/15 text-accent-2">
                <Icon className="size-5" aria-hidden />
              </span>
              <ArrowUpRight className="size-5 text-muted transition-all group-hover:text-white motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" aria-hidden />
            </div>
            <h3 className="mt-4 text-lg font-bold">{t(title)}</h3>
            <p className="mt-2 text-pretty text-sm leading-relaxed text-muted">{t(body)}</p>
          </Link>
        ))}
      </Reveal>
    </section>
  );
}

function Pricing({ t, quotes }: { t: Translate; quotes: Record<BillingPeriod, BillingQuote | null> }) {
  const [period, setPeriod] = useState<BillingPeriod>("annual");
  const quote = quotes[period];

  return (
    <section id="pricing" className="mx-auto max-w-7xl scroll-mt-6 px-4 py-14 sm:px-8 sm:py-20 lg:px-10">
      <h2 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">{t("pricing.title")}</h2>
      <p className="mt-2 text-pretty text-sm leading-relaxed text-muted">{t("pricing.subhead")}</p>
      <PlanChooser
        period={period}
        quotes={quotes}
        onSelect={setPeriod}
        freeAction={<Link href="/register" className={freeActionClass}>{t("pricing.startFree")}</Link>}
        proAction={
          quote ? (
            <Link href={"/pricing?period=" + period} className={proActionClass}>
              {t("landing.getPro", { price: formatMoney(quote.perMonth) })} <ArrowRight aria-hidden className="size-4 shrink-0" />
            </Link>
          ) : <Link href="/support" className={freeActionClass}>{t("pricing.support")}</Link>
        }
      />
      <Link href={`/pricing?period=${period}#comparison`} className="mx-auto mt-4 flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-accent-2 hover:text-white">
        {t("pricing.comparison")} <ArrowRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}

function Navigation({ t }: { t: Translate }) {
  return (
    <nav className="flex items-center justify-center gap-6 text-sm font-semibold text-muted" aria-label={t("nav.primary")}>
      <a href="#about" className="transition-colors hover:text-white">{t("landing.nav.features")}</a>
      <Link href="/news" className="transition-colors hover:text-white">{t("nav.news")}</Link>
      <a href="#pricing" className="transition-colors hover:text-white">{t("nav.pricing")}</a>
    </nav>
  );
}

export function LandingPage({ quotes }: { quotes: Record<BillingPeriod, BillingQuote | null> }) {
  const { t } = useT();
  return (
    <div className={`${styles.landing} min-h-dvh bg-background text-foreground`}>
      <header className="flex h-(--landing-bar) items-center border-b border-white/[0.08]">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 sm:px-8 lg:px-10">
          <Link href="/" aria-label={t("landing.home")}>
            <BrandLockup height={19} tone="dark" />
          </Link>
          <div className="hidden sm:block"><Navigation t={t} /></div>
          <div className="flex items-center gap-2 sm:gap-4">
            <LanguageToggle />
            <Link href="/login" className="inline-flex min-h-10 items-center justify-center rounded-xl px-1.5 text-sm font-bold transition-colors hover:text-accent-2">
              {t("account.signIn")}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <Hero t={t} />
        <About t={t} />
        <Pricing t={t} quotes={quotes} />
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-4 px-4 pt-8 md:flex-row md:justify-between lg:px-10">
          <BrandLockup height={19} tone="dark" />
          <Navigation t={t} />
          <Socials />
        </div>
        <PublicLinks />
        <p className="border-t border-border py-4 text-center text-[13px] text-muted">
          {t("landing.copyright", { year: new Date().getFullYear() })}
        </p>
      </footer>
    </div>
  );
}
