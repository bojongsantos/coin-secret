"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight, BadgeCheck, CircleUserRound, Crown, Layers3, Loader2,
  ReceiptText, RotateCw, ShieldCheck, type LucideIcon,
} from "lucide-react";
import { formatMoney } from "@/core/domain/billing/plans";
import type { CurrentUserDto } from "@/core/domain/identity";
import { useT } from "@/presentation/hooks/use-translate";
import { Reveal } from "@/presentation/ui/reveal";
import { PasswordForm, UsernameForm } from "./account-forms";
import { ProfilePicture } from "./profile-picture";

interface PaymentRow {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
}

function Card({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section className="cs-card min-w-0 space-y-5 p-4 sm:p-6">
      <h2 className="flex items-center gap-2.5 text-lg font-bold tracking-tight">
        <Icon aria-hidden className="size-5 text-accent-2" />{title}
      </h2>
      {children}
    </section>
  );
}

function Membership({ user }: { user: CurrentUserDto }) {
  const { t, locale } = useT();
  const pro = user.plan === "PREMIUM";
  const PlanIcon = pro ? Crown : Layers3;
  const expiry = user.accessExpiresAt && new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    dateStyle: "medium", timeStyle: "short",
  }).format(new Date(user.accessExpiresAt));
  return (
    <section className="cs-card flex flex-wrap items-center gap-4 p-4 sm:px-6">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-accent-blue/25 bg-accent-blue/10 text-accent-2">
          <PlanIcon aria-hidden className="size-5" />
        </span>
        <div>
          <h2 className="font-bold">{t(pro ? "billing.proTitle" : "sidebar.freeTitle")}</h2>
          <p className="mt-0.5 text-sm text-muted">
            {pro
              ? t(user.accessSource === "trial" ? "billing.trialActive" : "billing.proActive")
              : t("sidebar.freeBody")}
          </p>
        </div>
      </div>
      {pro ? expiry && (
        <p className="text-sm font-medium tabular-nums text-accent-2">{t("billing.accessUntil", { date: expiry })}</p>
      ) : (
        <Link href="/pricing" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-accent-blue/30 bg-accent-blue/10 px-4 text-sm font-semibold text-accent-2 transition-colors hover:bg-accent-blue/20 sm:w-auto">
          {t("billing.seePlans")}<ArrowUpRight aria-hidden className="size-4" />
        </Link>
      )}
    </section>
  );
}

function PaymentHistory() {
  const { t, locale } = useT();
  const [payments, setPayments] = useState<PaymentRow[] | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    fetch("/api/billing/history", { cache: "no-store", signal })
      .then(async response => {
        if (!response.ok) throw new Error("History unavailable");
        const payload = await response.json();
        if (!Array.isArray(payload.payments)) throw new Error("Invalid history");
        if (!controller.signal.aborted) setPayments(payload.payments);
      })
      .catch(() => { if (!controller.signal.aborted) setPayments("error"); });
    return () => controller.abort();
  }, [attempt]);

  if (!payments) return <Loader2 role="status" aria-label={t("common.loading")} className="size-5 animate-spin text-accent-2" />;
  if (payments === "error") return (
    <div className="flex items-center gap-3 text-sm text-muted">
      <p role="alert">{t("profile.historyFailed")}</p>
      <button type="button" aria-label={t("common.retry")} title={t("common.retry")} className="grid size-11 place-items-center rounded-[10px] border border-border hover:bg-surface-3"
        onClick={() => { setPayments(null); setAttempt(value => value + 1); }}>
        <RotateCw aria-hidden className="size-4" />
      </button>
    </div>
  );
  if (!payments.length) return <p className="text-sm text-muted">{t("billing.noPayments")}</p>;

  const language = locale === "id" ? "id-ID" : "en-US";
  const date = new Intl.DateTimeFormat(language, { dateStyle: "medium" });
  return (
    <ul className="divide-y divide-border">
      {payments.map(payment => (
        <li key={payment.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1 basis-52">
            <p className="font-mono">{payment.orderId}</p>
            <time className="text-muted" dateTime={payment.createdAt}>{date.format(new Date(payment.createdAt))}</time>
          </div>
          <strong className="tabular-nums">
            {payment.currency === "IDR" ? formatMoney(payment.amount) : new Intl.NumberFormat(language, {
              style: "currency", currency: payment.currency,
            }).format(payment.amount)}
          </strong>
          <span className="rounded-lg border border-border px-2.5 py-1 text-xs font-semibold">{payment.status}</span>
        </li>
      ))}
    </ul>
  );
}

interface AccountProps {
  user: CurrentUserDto;
  hasPassword: boolean;
  googleLink?: ReactNode;
}

export function AccountModule({ user, hasPassword, googleLink }: AccountProps) {
  const { t } = useT();
  const [name, setName] = useState(user.name);
  return (
    <Reveal stagger className="@container mx-auto w-full max-w-6xl space-y-4 [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("account.settings")}</h1>
      <Membership user={user} />
      <div className="grid min-w-0 items-start gap-4 @3xl:grid-cols-2">
        <Card title={t("billing.profile")} icon={CircleUserRound}>
          <ProfilePicture user={{ ...user, name }} />
          <UsernameForm name={name} onSaved={setName} />
          <div className="border-t border-border pt-4 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold">{t("auth.email")}</span>
              <span className={`inline-flex items-center gap-1.5 ${user.emailVerified ? "text-positive" : "text-muted"}`}>
                {user.emailVerified && <BadgeCheck aria-hidden className="size-4" />}
                {t(user.emailVerified ? "billing.verified" : "billing.unverified")}
              </span>
              {user.role === "ADMIN" && <span className="rounded-md bg-accent-blue/10 px-2 py-0.5 text-xs font-bold text-accent-2">Admin</span>}
            </div>
            <p className="mt-1 text-muted">{user.email}</p>
          </div>
        </Card>
        <div className="min-w-0 space-y-4">
          <Card title={t("profile.security")} icon={ShieldCheck}>
            <PasswordForm email={user.email} hasPassword={hasPassword} />
            {googleLink && <div className="border-t border-border pt-4">{googleLink}</div>}
          </Card>
          {!hasPassword && <Card title={t("billing.history")} icon={ReceiptText}><PaymentHistory /></Card>}
        </div>
      </div>
      {hasPassword && <Card title={t("billing.history")} icon={ReceiptText}><PaymentHistory /></Card>}
    </Reveal>
  );
}
