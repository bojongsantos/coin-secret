"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Check, Loader2, RotateCcw, Upload } from "lucide-react";
import { AVATARS } from "@/core/domain/identity/avatar";
import type { CurrentUserDto } from "@/core/domain/identity";
import { notifyAuthStateChanged } from "@/infrastructure/auth/auth-client";
import { useT } from "@/presentation/hooks/use-translate";

export function ProfilePicture({ user }: { user: CurrentUserDto }) {
  const { t } = useT();
  const [saved, setSaved] = useState(user.image ?? null);
  const [choice, setChoice] = useState<string | null>(saved);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"saved" | "invalid" | "failed" | null>(null);
  const dirty = choice !== saved;
  const names = [t("avatar.bull"), t("avatar.bear"), t("avatar.whale")];

  useEffect(() => {
    if (choice?.startsWith("blob:")) return () => URL.revokeObjectURL(choice);
  }, [choice]);

  function select(value: string | null, upload: File | null = null) {
    setChoice(value);
    setFile(upload);
    setNotice(null);
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/me/avatar", {
        method: "POST",
        headers: { "Content-Type": file?.type ?? "application/json" },
        body: file ?? JSON.stringify({ preset: choice }),
      });
      if (!response.ok) {
        setNotice([413, 415, 422].includes(response.status) ? "invalid" : "failed");
        return;
      }
      const { image } = await response.json() as { image: string | null };
      setSaved(image);
      select(image);
      setNotice("saved");
      notifyAuthStateChanged();
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={busy} className="min-w-0 border-b border-border pb-5">
      <legend className="sr-only">{t("avatar.title")}</legend>
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-accent-blue to-accent text-xl font-bold uppercase text-white ring-2 ring-border">
          {choice ? <Image unoptimized src={choice} alt={t("avatar.title")} width={80} height={80} className="size-full object-cover" /> : Array.from(user.name).slice(0, 2).join("")}
        </span>
        <div className="min-w-0 flex-1 basis-32">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-surface-3 px-3 text-sm font-semibold transition-colors hover:border-border-strong focus-within:ring-2 focus-within:ring-accent-blue">
            <Upload aria-hidden className="size-4 shrink-0" />{t("avatar.upload")}
            <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              const upload = event.target.files?.[0];
              event.target.value = "";
              if (!upload) return;
              if (!["image/jpeg", "image/png", "image/webp"].includes(upload.type) || !upload.size || upload.size > 8 * 1024 * 1024) {
                setNotice("invalid");
                return;
              }
              select(URL.createObjectURL(upload), upload);
            }} />
          </label>
          <p className="mt-1.5 text-xs text-muted">JPG, PNG, WebP · 8 MB</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {AVATARS.map((path, i) => (
          <button key={path} type="button" aria-label={names[i]} title={names[i]} aria-pressed={choice === path}
            onClick={() => select(path)} className="relative size-12 rounded-full ring-2 ring-border transition-shadow hover:ring-accent-blue aria-pressed:ring-accent-blue">
            <Image unoptimized src={path} alt="" width={48} height={48} className="rounded-full" />
            {choice === path && <Check aria-hidden className="absolute -bottom-1 -right-1 size-5 rounded-full bg-accent p-1 text-white" />}
          </button>
        ))}
        {!dirty && saved && (
          <button type="button" onClick={() => select(null)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground">
            <RotateCcw aria-hidden className="size-4" />{t("avatar.reset")}
          </button>
        )}
      </div>
      {dirty && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 text-sm font-semibold">
          <button type="button" onClick={save} aria-busy={busy} aria-label={t("avatar.save")} className="inline-flex min-h-11 items-center justify-center rounded-[10px] bg-accent px-4 text-white transition-colors hover:bg-accent-blue/85 disabled:opacity-60">
            {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : t("avatar.save")}
          </button>
          <button type="button" className="min-h-11 hover:text-accent-2" onClick={() => select(saved)}>{t("avatar.cancel")}</button>
        </div>
      )}
      {notice && <p role="status" className={`mt-2 text-sm ${notice === "saved" ? "text-positive" : "text-negative"}`}>{t(`avatar.${notice}`)}</p>}
    </fieldset>
  );
}
