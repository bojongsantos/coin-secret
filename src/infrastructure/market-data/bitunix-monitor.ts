import { DEFAULT_WATCHLIST } from "@/config/default-watchlist";
import type { ActiveSetup } from "@/core/application/ports/active-setup-port";
import type { SdScanHit, SdScanResult } from "@/core/application/scanner/supply-demand-scan-service";
import { needsQuoteVerification } from "@/core/domain/analysis/signal-filters";
import { setupSignature } from "@/core/domain/analysis/setup-signature";
import { isTerminalSetupStatus } from "@/core/domain/analysis/setup-lifecycle";
import { contractSymbol, priceScale } from "@/infrastructure/market-data/bitunix-client";

type Quote = { at: number; price: number };
type Observation = { plan: SdScanHit; crossed: boolean };
const contracts = new Map(DEFAULT_WATCHLIST.map(symbol => [contractSymbol(symbol), symbol]));

/** Transient guard only. Replaying the closed tape is the sole authority on outcomes. */
export function createQuoteMonitor() {
  const quotes = new Map<string, Quote>();
  const watched = new Map<string, Map<string, Observation>>();
  let version = -Infinity;

  function observe(data: unknown, now: number) {
    if (!data || typeof data !== "object") return;
    const { ch, symbol: contract, data: trades } = data as Record<string, unknown>;
    const symbol = contracts.get(String(contract));
    if (!symbol || ch !== "trade" || !Array.isArray(trades)) return;
    for (const trade of trades) {
      const price = Number(trade?.p) / priceScale(symbol);
      const at = typeof trade?.t === "number" ? trade.t : Date.parse(trade?.t);
      if (!Number.isFinite(price) || !(price > 0) || !Number.isFinite(at) || at < now - 15_000 || at > now + 2_000) continue;
      if (at >= (quotes.get(symbol)?.at ?? 0)) quotes.set(symbol, { at, price });
      for (const observation of watched.get(symbol)?.values() ?? []) {
        const { plan } = observation;
        if (at >= (plan.publishedAt ?? 0) * 1000 && needsQuoteVerification(plan, price)) observation.crossed = true;
      }
    }
  }

  function remember(scan: SdScanResult) {
    const scannedAt = Date.parse(scan.scannedAt);
    if (!Number.isFinite(scannedAt) || scannedAt <= version) return;
    version = scannedAt;
    const previous = new Map(watched);
    watched.clear();
    for (const plan of [...scan.demand, ...scan.supply]) {
      if (plan.exchange !== "bitunix") continue;
      const signature = setupSignature(plan);
      const bucket = watched.get(plan.symbol) ?? new Map<string, Observation>();
      const last = previous.get(plan.symbol)?.get(signature);
      // A return across entry cannot re-arm a crossed offer. Only a verified
      // change of status or a *different* publication releases this latch.
      const crossed = Boolean(last?.crossed && last.plan.status === plan.status);
      bucket.set(signature, { plan, crossed });
      watched.set(plan.symbol, bucket);
    }
  }

  function pending(plan: ActiveSetup, now = Date.now()) {
    if (plan.exchange !== "bitunix" || isTerminalSetupStatus(plan.status)) return false;
    const entry = watched.get(plan.symbol)?.get(setupSignature(plan));
    const quote = quotes.get(plan.symbol);
    return Boolean(entry && entry.plan.status === plan.status && (entry.crossed || entry.plan.verificationPending || now - version >= 300_000))
      || Boolean(quote && quote.at >= (plan.publishedAt ?? 0) * 1000 && now - quote.at <= 15_000 && needsQuoteVerification(plan, quote.price));
  }

  function overlay(scan: SdScanResult, now = Date.now()): SdScanResult {
    function update(plan: SdScanHit): SdScanHit {
      if (plan.exchange !== "bitunix") return plan;
      const quote = quotes.get(plan.symbol);
      const price = quote && now - quote.at <= 15_000 && quote.at >= (plan.publishedAt ?? 0) * 1000 ? quote.price : plan.lastPrice;
      const blocked = pending(plan, now) || (price !== undefined && needsQuoteVerification(plan, price));
      return { ...plan, lastPrice: price, ...(blocked ? { verificationPending: true } : {}) };
    }
    return { ...scan, demand: scan.demand.map(update), supply: scan.supply.map(update) };
  }

  return { observe, remember, pending, overlay };
}

// The Next instrumentation and the route handlers can be separate server bundles.
const shared = globalThis as typeof globalThis & { coinSecretMonitor?: ReturnType<typeof createQuoteMonitor> };
export const quoteMonitor = shared.coinSecretMonitor ??= createQuoteMonitor();

export function watchBitunixTrades() {
  let backoff = 1_000;
  function connect() {
    let socket: WebSocket;
    const retry = () => {
      setTimeout(connect, backoff).unref();
      backoff = Math.min(60_000, backoff * 2);
    };
    try { socket = new WebSocket("wss://fapi.bitunix.com/public/"); }
    catch { retry(); return; }
    let received = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - received > 35_000) { socket.close(); return; }
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: "ping", ping: Math.floor(Date.now() / 1000) }));
    }, 15_000);
    timer.unref();
    socket.onopen = () => {
      const args = [...contracts.keys()].map(symbol => ({ symbol, ch: "trade" }));
      socket.send(JSON.stringify({ op: "subscribe", args }));
    };
    socket.onmessage = ({ data }) => {
      try {
        const event = JSON.parse(String(data));
        if (event?.ch !== "trade") return;
        received = Date.now();
        backoff = 1_000;
        quoteMonitor.observe(event, received);
      } catch { /* A malformed update is never evidence for trade status. */ }
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => { clearInterval(timer); retry(); };
  }
  connect();
}
