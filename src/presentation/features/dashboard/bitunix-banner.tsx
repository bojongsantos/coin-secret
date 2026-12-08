import Image from "next/image";
import { usePlan } from "@/presentation/features/access/plan-provider";

export function BitunixBanner() {
  const { showFreePlanAds } = usePlan();
  if (!showFreePlanAds) return null;

  return (
    <aside aria-label="Sponsored" className="w-full max-w-[660px] self-center">
      <p className="mb-1 text-xs text-muted">Sponsored</p>
      <a
        href="https://www.bitunix.com/register?vipCode=coinsecret"
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="block overflow-hidden rounded-xl border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Image
          src="/ads/bitunix-academy.png"
          alt="Bitunix Academy — Better Liquidity, Better Trading"
          width={1590}
          height={360}
          sizes="(max-width: 700px) 100vw, 660px"
          className="h-auto w-full"
        />
      </a>
    </aside>
  );
}
