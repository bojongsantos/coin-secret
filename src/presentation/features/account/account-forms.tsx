"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheckCircle2, CircleAlert, KeyRound, Loader2, Save } from "lucide-react";
import { passwordChangeIssue, passwordLength, profileName } from "@/core/domain/identity/profile";
import { authClient, notifyAuthStateChanged } from "@/infrastructure/auth/auth-client";
import { useT } from "@/presentation/hooks/use-translate";
import { PasswordField } from "@/presentation/ui/password-field";
import type { MessageKey } from "@/shared/i18n/messages";

const inputStyle = "h-11 w-full min-w-0 rounded-[10px] border border-border bg-surface-2 px-3.5 text-base outline-none transition-colors hover:border-border-strong focus:border-accent-blue focus:ring-2 focus:ring-accent-blue/20 sm:text-sm";
const buttonStyle = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors enabled:hover:bg-accent/90 disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-muted sm:w-auto";

function requestError(status: number, fallback: MessageKey) {
  if (status === 401) return "profile.signInAgain";
  if (status === 429) return "profile.tooMany";
  return fallback;
}

function Notice({ message }: { message: MessageKey | null }) {
  const { t } = useT();
  if (!message) return null;
  const saved = message === "profile.saved" || message === "billing.passwordChanged";
  const Icon = saved ? CheckCircle2 : CircleAlert;
  return (
    <p role={saved ? "status" : "alert"} className={`flex items-start gap-2 text-sm ${saved ? "text-positive" : "text-negative"}`}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />{t(message)}
    </p>
  );
}

export function UsernameForm({ name, onSaved }: { name: string; onSaved: (value: string) => void }) {
  const { t } = useT();
  const [draft, setDraft] = useState(name);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<MessageKey | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const normalized = profileName(draft);
    if (!normalized) return setMessage("profile.invalid");
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await authClient.updateUser({ name: normalized });
      if (error) return setMessage(requestError(error.status, "profile.failed"));
      setDraft(normalized);
      onSaved(normalized);
      setMessage("profile.saved");
      notifyAuthStateChanged();
    } catch {
      setMessage("profile.failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={save} className="space-y-3">
      <div>
        <label htmlFor="profile-name" className="mb-1.5 block text-sm font-semibold">{t("profile.username")}</label>
        <input
          id="profile-name" required autoComplete="nickname" minLength={2} maxLength={80}
          value={draft} disabled={busy} aria-describedby="profile-name-hint" className={inputStyle}
          onChange={event => { setDraft(event.target.value); setMessage(null); }}
        />
        <p id="profile-name-hint" className="mt-2 text-sm text-muted">{t("profile.nameHint")}</p>
      </div>
      <button type="submit" aria-busy={busy} aria-label={t("profile.save")} disabled={busy || draft === name} className={buttonStyle}>
        {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <><Save aria-hidden className="size-4" />{t("profile.save")}</>}
      </button>
      <Notice message={message} />
    </form>
  );
}

const passwordErrors = {
  INVALID_PASSWORD: "profile.wrongPassword",
  INVALID_NEW_PASSWORD: "profile.passwordInvalid",
  PASSWORD_REUSED: "profile.passwordReused",
} as const;

export function PasswordForm({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<MessageKey | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    const issue = passwordChangeIssue(currentPassword, newPassword);
    if (issue) return setMessage(passwordErrors[issue]);
    if (newPassword !== data.get("confirmation")) return setMessage("auth.passwordMismatch");
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
      if (error) {
        return setMessage(requestError(error.status, error.code === "INVALID_PASSWORD" ? "profile.wrongPassword" : "billing.passwordFailed"));
      }
      form.reset();
      setMessage("billing.passwordChanged");
      notifyAuthStateChanged();
    } catch {
      setMessage("billing.passwordFailed");
    } finally {
      setBusy(false);
    }
  }

  if (!hasPassword) return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-muted">{t("profile.verifyPassword")}</p>
      <Link href="/forgot-password" className={buttonStyle}>
        <KeyRound aria-hidden className="size-4" />{t("profile.setPassword")}
      </Link>
    </div>
  );

  return (
    <form method="post" onSubmit={save} onInput={() => setMessage(null)} className="space-y-3">
      <input type="hidden" autoComplete="username" value={email} />
      <fieldset disabled={busy} className="min-w-0 space-y-3.5">
        <legend className="sr-only">{t("billing.changePassword")}</legend>
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <label htmlFor="current-password" className="text-sm font-semibold">{t("billing.currentPassword")}</label>
            <Link href="/forgot-password" className="text-sm font-medium text-accent-2 hover:underline">{t("auth.forgotPassword")}</Link>
          </div>
          <PasswordField id="current-password" name="currentPassword" autoComplete="current-password" required
            maxLength={passwordLength.max} className={inputStyle} />
        </div>
        <div>
          <label htmlFor="new-password" className="mb-1.5 block text-sm font-semibold">{t("billing.newPassword")}</label>
          <PasswordField id="new-password" name="newPassword" autoComplete="new-password" required
            aria-describedby="password-hint" minLength={passwordLength.min} maxLength={passwordLength.max} className={inputStyle} />
          <p id="password-hint" className="mt-2 text-sm text-muted">{t("profile.passwordHint")}</p>
        </div>
        <div>
          <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-semibold">{t("auth.confirmPassword")}</label>
          <PasswordField id="confirm-password" name="confirmation" autoComplete="new-password" required
            minLength={passwordLength.min} maxLength={passwordLength.max} className={inputStyle} />
        </div>
        <button type="submit" aria-busy={busy} aria-label={t("billing.savePassword")} disabled={busy} className={buttonStyle}>
          {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <><KeyRound aria-hidden className="size-4" />{t("billing.savePassword")}</>}
        </button>
      </fieldset>
      <Notice message={message} />
    </form>
  );
}
