"use client";

/* eslint-disable @next/next/no-img-element -- Preview uses admin-managed URLs and optimized uploads. */
import { WrappingField } from "./wrapping-field";
import { useState } from "react";

type Ad = { image: string; alt: string; href: string };
const empty: Ad = { image: "", alt: "", href: "" };
const inputClass = "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2";

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the image."));
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(file);
  });
}

export function DashboardAdEditor({ initialAd }: { initialAd: Ad | null }) {
  const [saved, setSaved] = useState(initialAd);
  const [draft, setDraft] = useState(initialAd ?? empty);
  const [file, setFile] = useState<File | null>(null);
  const [fileVersion, setFileVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function persist(remove: boolean) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (!remove && file && file.size > 8 * 1024 * 1024) throw new Error("Choose an image under 8 MB.");
      const upload = !remove && file ? await readFile(file) : undefined;
      const ad = remove ? null : { ...draft, image: upload ? "/ads/bitunix-academy.jpg" : draft.image };
      const response = await fetch("/api/dashboard-ad", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ad, upload }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? "Could not save the ad.");
      setSaved(result.ad);
      setDraft(result.ad ?? empty);
      setFile(null);
      setFileVersion((value) => value + 1);
      setMessage(remove ? "Ad removed." : "Ad saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the ad.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="max-w-3xl space-y-5">
      <header><h1 className="text-xl font-semibold">Dashboard Ads</h1>
        <p className="mt-1 text-sm text-muted">Manage the banner shown to guests and Free accounts.</p></header>
      {saved && <img src={saved.image} alt={saved.alt} referrerPolicy="no-referrer" className="h-auto w-full rounded-xl" />}
      <form onSubmit={(event) => { event.preventDefault(); void persist(false); }}>
        <fieldset disabled={busy} className="space-y-4 rounded-xl border border-border bg-surface p-4">
          <label className="block text-sm">Image file
            <input key={fileVersion} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className={inputClass} />
          </label>
          <label className="block text-sm">Image URL (optional when uploading)
            <WrappingField value={draft.image.startsWith("data:") ? "" : draft.image} onChange={(event) => setDraft({ ...draft, image: event.target.value })} maxLength={2048} className={inputClass} />
          </label>
          <label className="block text-sm">Image description
            <WrappingField required value={draft.alt} onChange={(event) => setDraft({ ...draft, alt: event.target.value })} maxLength={200} className={inputClass} />
          </label>
          <label className="block text-sm">Destination URL
            <WrappingField type="url" required value={draft.href} onChange={(event) => setDraft({ ...draft, href: event.target.value })} maxLength={2048} className={inputClass} />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="rounded-lg bg-accent px-4 py-2 text-sm text-white">{busy ? "Working…" : saved ? "Save changes" : "Add ad"}</button>
            {saved && <button type="button" className="rounded-lg border border-border px-4 py-2 text-sm text-negative" onClick={() => { if (window.confirm("Remove the dashboard ad?")) void persist(true); }}>Remove ad</button>}
          </div>
          {error && <p role="alert" className="text-sm text-negative">{error}</p>}
          {message && <p role="status" className="text-sm text-positive">{message}</p>}
        </fieldset>
      </form>
    </section>
  );
}
