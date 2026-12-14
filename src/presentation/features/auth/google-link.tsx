"use client";

import { useState } from "react";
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

  if (linked) return <p className="mt-4 text-sm text-muted">{t("auth.googleLinked")}</p>;

  return (
    <div className="mt-4">
      <button type="button" disabled={pending} onClick={linkGoogle} className="inline-flex items-center gap-2 rounded-lg border border-[#dadce0] bg-white px-3 py-2 text-sm font-semibold text-[#1f1f1f] enabled:hover:border-[#8ab4f8] disabled:opacity-60">
        <GoogleMark />
        {t("auth.googleLink")}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-negative">{t("auth.googleLinkFailed")}</p>}
    </div>
  );
}
