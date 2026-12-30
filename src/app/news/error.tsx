"use client";
import { RotateCcw } from "lucide-react";
import { useT } from "@/presentation/hooks/use-translate";
import { AppShell } from "@/presentation/layout/app-shell";

export default function NewsError({ reset }: { reset: () => void }) {
  const { t } = useT();
  return (
    <AppShell>
      <section className="rounded-2xl border border-border bg-surface px-4 py-10 text-center">
        <h1 className="text-2xl font-bold">{t("news.unavailable")}</h1>
        <button type="button" onClick={reset} className="cs-primary mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white">
          <RotateCcw aria-hidden className="size-4" />{t("common.retry")}
        </button>
      </section>
    </AppShell>
  );
}
