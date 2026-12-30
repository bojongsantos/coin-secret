import Link from "next/link";
import { TrendingDown, TrendingUp } from "lucide-react";
import type { ScannerOpportunity } from "@/core/domain/models";
import { CoinIcon } from "@/presentation/ui/coin-icon";
import { Sparkline } from "@/presentation/ui/sparkline";
import { Badge } from "@/presentation/ui/badge";
import { useT } from "@/presentation/hooks/use-translate";
import { formatPrice } from "@/shared/lib/format";

interface OpportunityCardProps {
  data: ScannerOpportunity;
}

export function OpportunityCard({ data }: OpportunityCardProps) {
  const { t } = useT();
  const long = data.setup === "long";
  const trendUp = long;
  const TrendIcon = trendUp ? TrendingUp : TrendingDown;
  const trendColor = trendUp ? "var(--color-positive)" : "var(--color-negative)";

  return (
    <Link
      href={{ pathname: "/analysis", query: {
        symbol: data.pair.symbol, tf: data.timeframe, ...(data.signature ? { setup: data.signature } : {}),
      } }}
      className="cs-card flex min-w-0 w-full flex-col gap-3 p-4 transition-colors hover:border-border-strong"
    >
      <div className="flex items-start justify-between">
        <span className="flex size-6 items-center justify-center rounded-md bg-surface-3 text-xs font-bold text-muted-2">
          {data.rank}
        </span>
        <span className="inline-flex items-center gap-1 text-sm font-bold tabular-nums text-accent-2">
          {data.confidence}%
        </span>
      </div>

      <div>
        <div className="flex items-center gap-1.5">
          <CoinIcon symbol={data.pair.symbol} size={28} />
          <span className="break-all text-[15px] font-bold">{data.pair.base}</span>
          <span className="text-xs text-muted">{data.timeframe}</span>
          <TrendIcon className="size-4" style={{ color: trendColor }} />
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs">
          <span className="text-muted-2">{data.pair.price === null ? "—" : "$" + formatPrice(data.pair.price)}</span>
          {data.pair.change24h !== null && <span className={data.pair.change24h >= 0 ? "text-positive" : "text-negative"}>
            {data.pair.change24h >= 0 ? "+" : ""}
            {data.pair.change24h.toFixed(2)}%
          </span>}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-foreground">{data.pattern}</span>
        <Badge tone={long ? "positive" : "negative"} className="uppercase">
          {data.setup} Setup
        </Badge>
      </div>

      {data.verificationPending ? (
        <div className="-mt-1"><Badge tone="warning" className="text-xs">{t("signals.verifying")}</Badge></div>
      ) : data.status && (
        <div className="-mt-1">
          <Badge tone={data.status === "Running" || data.status === "Target 1 reached" || data.status === "Target 2 reached" ? "positive" : data.status === "Filled" ? "blue" : data.status === "Limit Order" ? "warning" : "neutral"} className="text-xs">
            {data.status}
          </Badge>
        </div>
      )}

      <div className="mt-auto w-full">
        <Sparkline data={data.sparkline} width={258} height={36} stroke={trendColor} />
      </div>
    </Link>
  );
}
