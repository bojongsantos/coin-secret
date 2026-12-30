"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/presentation/hooks/use-translate";
import { statusMessageKey } from "@/shared/i18n/messages";
import { formatPrice } from "@/shared/lib/format";

interface HistoryRow {
  signature: string;
  symbol: string;
  timeframe: string;
  direction: string;
  firstSeenAt: string;
  status: string;
  entry: number;
  stopLoss: number;
  target1: number;
  target2: number;
}

export function SignalHistory({ missedOnly }: { missedOnly: boolean }) {
  const { t, locale } = useT();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ rows: HistoryRow[]; more: boolean } | "error" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    fetch(`/api/signals/history?page=${page}&missed=${missedOnly ? 1 : 0}`, { signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("History unavailable");
        const payload = await response.json();
        if (!controller.signal.aborted) setResult(payload);
      })
      .catch(() => { if (!controller.signal.aborted) setResult("error"); });
    return () => controller.abort();
  }, [page, missedOnly, attempt]);

  const date = new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
  });
  const changePage = (next: number) => { setResult(null); setPage(next); };
  if (!result) return <div className="flex justify-center py-8 text-muted" role="status"><Loader2 aria-hidden className="size-5 animate-spin" /><span className="sr-only">{t("common.loading")}</span></div>;
  if (result === "error") return (
    <p role="alert" className="py-6 text-center text-sm text-muted">
      {t("signals.archive.error")} <button className="text-accent-blue" onClick={() => { setResult(null); setAttempt(attempt + 1); }}>{t("common.retry")}</button>
    </p>
  );
  return (
    <div className="min-w-0 text-xs">
      <p className="mb-3 text-muted">{t(missedOnly ? "signals.archive.missed" : "signals.archive.info")}</p>
      {result.rows.length === 0 && <p className="py-6 text-center text-muted">{t("signals.archive.empty")}</p>}
      <div className="divide-y divide-border">
        {result.rows.map((row) => {
          const key = statusMessageKey(row.status);
          const query = new URLSearchParams({ symbol: row.symbol, tf: row.timeframe, setup: row.signature });
          return (
            <Link key={row.signature} href={`/analysis?${query}`} prefetch={false}
              className="grid min-w-0 gap-3 py-4 hover:bg-surface-2 lg:grid-cols-[1fr_1.4fr] lg:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  <span>{row.symbol} · {row.timeframe}</span>
                  <span className="uppercase">{row.direction}</span>
                  <span className="rounded bg-surface-3 px-2 py-1">{key ? t(key) : row.status}</span>
                </div>
                <p className="mt-1 text-muted">{t("signals.archive.published")} {date.format(new Date(row.firstSeenAt))}</p>
              </div>
              <div className="grid grid-cols-2 gap-2 break-all tabular-nums sm:grid-cols-4">
                {([["Entry", row.entry], ["TP1", row.target1], ["TP2", row.target2], ["SL", row.stopLoss]] as const)
                  .map(([label, price]) => <div key={label}><span className="block text-muted">{label}</span>{formatPrice(price)}</div>)}
              </div>
            </Link>
          );
        })}
      </div>
      {(page > 1 || result.more) && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <button disabled={page === 1} onClick={() => changePage(page - 1)} className="p-2 disabled:opacity-40">{t("signals.archive.previous")}</button>
          {page}
          <button disabled={!result.more} onClick={() => changePage(page + 1)} className="p-2 disabled:opacity-40">{t("signals.archive.next")}</button>
        </div>
      )}
    </div>
  );
}
