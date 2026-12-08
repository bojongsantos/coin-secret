/* eslint-disable @next/next/no-img-element -- Admin-managed URLs and optimized uploads are rendered directly. */
import { useEffect, useState } from "react";
import { usePlan } from "@/presentation/features/access/plan-provider";

export function BitunixBanner() {
  const { showFreePlanAds } = usePlan();
  return showFreePlanAds ? <SponsoredBanner /> : null;
}

function SponsoredBanner() {
  const [ad, setAd] = useState<{ image: string; alt: string; href: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard-ad", { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((result) => { if (!controller.signal.aborted) setAd(result?.ad ?? null); })
      .catch(() => { if (!controller.signal.aborted) setAd(null); });
    return () => controller.abort();
  }, []);
  if (!ad) return null;

  return (
    <aside aria-label="Sponsored" className="w-full max-w-[660px] self-center">
      <p className="mb-1 text-xs text-muted">Sponsored</p>
      <a
        href={ad.href}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="block overflow-hidden rounded-xl border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <img
          src={ad.image}
          alt={ad.alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          className="h-auto w-full"
        />
      </a>
    </aside>
  );
}
