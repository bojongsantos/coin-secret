"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { authClient, notifyAuthStateChanged } from "@/infrastructure/auth/auth-client";
import { safeRedirectPath } from "@/shared/lib/safe-redirect";
import { BrandLockup, BRAND_NAME } from "@/presentation/ui/brand-logo";
import { useT } from "@/presentation/hooks/use-translate";
import { PasswordField } from "@/presentation/ui/password-field";
import { GoogleMark } from "@/presentation/features/auth/google-mark";
import { REGISTRATION_TRIAL_DAYS } from "@/core/domain/access/subscription";

export function AuthForm({ mode, googleEnabled = false }: { mode: "login" | "register"; googleEnabled?: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);

  async function signInWithGoogle() {
    setLoading(true);
    setError(null);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        requestSignUp: mode === "register",
        callbackURL: safeRedirectPath(params.get("next")),
        errorCallbackURL: "/login?google=failed",
      });
      if (result.error) setError(t("auth.googleFailed"));
    } catch {
      setError(t("auth.unavailable"));
    } finally {
      setLoading(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setVerificationEmail(null);
    if (mode === "register" && password !== confirmPassword) {
      setError(t("auth.passwordMismatch"));
      setLoading(false);
      return;
    }
    try {
      const result = mode === "register"
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) {
        setError(result.error.status >= 500 || result.error.code === "AUTH_SERVICE_UNAVAILABLE"
          ? t("auth.unavailable") : result.error.message ?? t("auth.failed"));
        if (mode === "login" && result.error.code === "EMAIL_NOT_VERIFIED") {
          setVerificationEmail(email.trim());
        }
        return;
      }
      if (mode === "register") {
        router.replace(`/verify-email?email=${encodeURIComponent(email.trim())}`);
        return;
      }
      notifyAuthStateChanged();
      router.replace(safeRedirectPath(params.get("next")));
      router.refresh();
    } catch {
      setError(t("auth.unavailable"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4 text-foreground">
      <div className="animate-pop w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl">
        <Link href="/" className="mb-6 flex items-center justify-center" aria-label={BRAND_NAME}>
          <BrandLockup height={34} />
        </Link>
        <h1 className="text-xl font-bold">{t(mode === "login" ? "auth.signInTitle" : "auth.signUpTitle")}</h1>
        <p className="mt-1 text-sm text-muted">{t(mode === "login" ? "auth.signInBlurb" : "auth.signUpBlurb")}</p>
        {mode === "register" && <p className="mt-3 text-sm text-accent-blue">{t("auth.trialHint", { days: REGISTRATION_TRIAL_DAYS })}</p>}
        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === "register" && <label className="block text-xs font-semibold">{t("auth.name")}<input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm focus:border-accent/60 focus:outline-none" /></label>}
          <label className="block text-xs font-semibold">{t("auth.email")}<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm focus:border-accent/60 focus:outline-none" /></label>
          <div><label htmlFor="auth-password" className="block text-xs font-semibold">{t("auth.password")}</label><PasswordField id="auth-password" required minLength={10} maxLength={128} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm focus:border-accent/60 focus:outline-none" /></div>
          {mode === "register" && <div><label htmlFor="auth-confirm-password" className="block text-xs font-semibold">{t("auth.confirmPassword")}</label><PasswordField id="auth-confirm-password" required minLength={10} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm focus:border-accent/60 focus:outline-none" /></div>}
          {mode === "login" && <Link href="/forgot-password" className="block text-right text-xs font-semibold text-accent-2">{t("auth.forgotPassword")}</Link>}
          {(error || params.get("google") === "failed") && <p role="alert" className="rounded-lg border border-negative/30 bg-negative/10 p-3 text-xs text-negative">{error ?? t("auth.googleFailed")}</p>}
          {verificationEmail && <Link href={`/verify-email?email=${encodeURIComponent(verificationEmail)}`} className="block text-sm font-semibold text-accent-2 hover:underline">{t("auth.verifyTitle")}</Link>}
          <button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-accent to-accent-blue py-2.5 text-sm font-bold text-white disabled:opacity-60">{loading && <Loader2 className="size-4 animate-spin" />}{t(mode === "login" ? "account.signIn" : "account.signUp")}</button>
        </form>
        {googleEnabled && (
          <button type="button" disabled={loading} onClick={signInWithGoogle} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-[#dadce0] bg-white px-3 py-2.5 text-sm font-semibold text-[#1f1f1f] enabled:hover:border-[#8ab4f8] disabled:opacity-60">
            <GoogleMark />
            {t("auth.googleContinue")}
          </button>
        )}
        <p className="mt-5 text-center text-xs text-muted">{t(mode === "login" ? "auth.noAccount" : "auth.haveAccount")} <Link className="font-semibold text-accent-2 hover:underline" href={mode === "login" ? "/register" : "/login"}>{t(mode === "login" ? "account.signUp" : "account.signIn")}</Link></p>
      </div>
    </main>
  );
}
