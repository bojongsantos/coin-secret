export async function register() {
  // Keep builds, development, paused migrations and credential-free previews inert.
  if (process.env.NODE_ENV !== "production"
    || process.env.NEXT_PHASE === "phase-production-build" || !process.env.CRON_SECRET
    || process.env.COINSECRET_MIGRATION_PAUSED === "1" || process.env.SIGNALS_AUTO_REFRESH === "0"
    || (process.env.NEXT_PUBLIC_SIGNAL_EXCHANGE ?? "bitunix") !== "bitunix") return;
  // Keep the Node-only database driver out of the Edge instrumentation bundle.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startScanner } = await import("@/infrastructure/monitoring/scanner-clock");
    const { createScannerWindows } = await import("@/infrastructure/monitoring/scanner-windows");
    startScanner(createScannerWindows(".next/cache/coinsecret"));
  }
}
