"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { authClient } from "@/infrastructure/auth/auth-client";
import { useT } from "@/presentation/hooks/use-translate";
import { GoogleMark } from "@/presentation/features/auth/google-mark";

export function GoogleLink({ linked, failed }: { linked: boolean; failed: boolean }) {
  const { t } = useT();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(failed);

  async function linkGoogle() {
    setPending(true);
    setError(false);
    try {
      const result = await authClient.linkSocial({
        provider: "google",
        callbackURL: "/account",
        errorCallbackURL: "/account?google=failed",
      });
      if (result.error) setError(true);
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  if (linked) return (
    <p className="flex items-center gap-2.5 text-sm font-medium">
      <GoogleMark />{t("auth.googleLinked")}
      <CheckCircle2 aria-hidden className="ml-auto size-4 shrink-0 text-positive" />
    </p>
  );

  return (
    <div>
      <button type="button" disabled={pending} aria-busy={pending} onClick={linkGoogle} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-[#dadce0] bg-white px-3 py-2 text-sm font-semibold text-[#1f1f1f] transition-colors enabled:hover:border-[#8ab4f8] disabled:opacity-60 sm:w-auto">
        {pending ? <Loader2 aria-hidden className="size-5 animate-spin" /> : <GoogleMark />}
        {t("auth.googleLink")}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-negative">{t("auth.googleLinkFailed")}</p>}
    </div>
  );
}
