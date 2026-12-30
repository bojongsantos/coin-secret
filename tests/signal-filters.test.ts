import test from "node:test";
import assert from "node:assert/strict";
import { filterSignals } from "@/core/domain/analysis/signal-filters";

const hit = {
  symbol: "RAYUSDT", exchange: "bitunix", direction: "long", entry: 100, status: "Limit Order",
} as const;

test("near entry uses the pinned quote on the correct side, including the exact 1% boundary", () => {
  const long = { ...hit, lastPrice: 101 };
  const short = { ...hit, direction: "short" as const, lastPrice: 99 };
  const far = { ...hit, lastPrice: 101.01 };
  const rows = [
    { ...long, target1: 101 }, { ...short, target1: 99 }, { ...long, target1: 100.5 }, { ...short, target1: 99.5 },
    long, short, far, { ...long, verificationPending: true }, { ...long, lastPrice: 100 },
    { ...short, entry: Number.POSITIVE_INFINITY }, { ...short, entry: Number.NaN },
    { ...short, lastPrice: 100.01 }, { ...long, lastPrice: 99.99 }, { ...short, lastPrice: Number.NaN },
  ];
  assert.deepEqual(filterSignals(rows, "near", []), [long, short]);
  assert.deepEqual(filterSignals(rows, "ready", []), [long, short, far]);
  assert.deepEqual(filterSignals([hit], "near", [{ symbol: hit.symbol, exchange: "binance", price: 101 }]), []);
  assert.deepEqual(filterSignals([hit], "near", [{ symbol: hit.symbol, exchange: "bitunix", price: 101 }]), [hit]);
});

test("running includes fills and excludes target 1 while all retains unverified rows", () => {
  const rows = ["Running", "Filled", "Target 1 reached", "Limit Order"].map((status) => ({ ...hit, status }));
  const hits = [...rows, { ...rows[0], verificationPending: true }];
  assert.deepEqual(filterSignals(hits, "running", []), rows.slice(0, 2));
  assert.deepEqual(filterSignals(hits, "target", []), [rows[2]]);
  assert.deepEqual(filterSignals(hits, "all", []), hits);
});
