import assert from "node:assert/strict";
import test from "node:test";
import { loadMarketSnapshot } from "@/core/application/market-data/source-selection";
import {
  bitunixMarketData,
  fetchBitunixKlines,
  fetchBitunixUsdtSymbols,
} from "@/infrastructure/market-data/bitunix-client";

const step = 15 * 60_000;
const end = Date.UTC(2026, 11, 14, 12);
const symbol = "BTCUSDT";

test("Bitunix loads a multi-page closed-candle window with exclusive page boundaries", async (t) => {
  const requests: URL[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    requests.push(url);
    const before = Number(url.searchParams.get("endTime"));
    const count = Number(url.searchParams.get("limit"));
    const nextOpen = Math.ceil(before / step) * step;
    const data = Array.from({ length: count }, (_, index) => ({
      time: nextOpen - (index + 1) * step,
      open: "98", high: "102", low: "97", close: "101", baseVol: "5", quoteVol: "500",
    }));
    return Response.json({ code: 0, data });
  });

  const candles = await fetchBitunixKlines({ symbol, timeframe: "15m", limit: 300, endTime: end });
  assert.deepEqual(requests.map((url) => url.searchParams.get("limit")), ["200", "100"]);
  assert.equal(requests[0].searchParams.get("type"), "LAST_PRICE");
  assert.equal(candles.length, 300);
  assert.equal(candles[0].time, (end - 299 * step) / 1_000);
  assert.equal(candles.at(-1)?.time, end / 1_000);
  assert.equal(new Set(candles.map(({ time }) => time)).size, 300);
  assert.deepEqual(candles.at(-1), { time: end / 1_000, open: 98, high: 102, low: 97, close: 101, volume: 5 });
});

test("Bitunix catalog keeps trading USDT pairs and ticker uses traded price and quote volume", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const data = input.endsWith("trading_pairs") ? [
      { symbol: "1INCHUSDT", quote: "USDT", symbolStatus: "OPEN" },
      { symbol: "OLDUSDT", quote: "USDT", symbolStatus: "CLOSE" },
    ] : [
      { symbol, open: "100", lastPrice: "110", markPrice: "88", high: "115", low: "95", quoteVol: "5000", baseVol: "50" },
    ];
    return Response.json({ code: 0, data });
  });
  assert.deepEqual(await fetchBitunixUsdtSymbols(), ["1INCHUSDT"]);
  const [ticker] = await bitunixMarketData.fetchTickers24h([symbol]);
  assert.equal(ticker.lastPrice, 110);
  assert.equal(ticker.quoteVolume, 5_000);
  assert.ok(Math.abs(ticker.priceChangePercent - 10) < 1e-9);
});

test("recent Bitunix history reuses closed candles and fetches only newly closed bars", async (t) => {
  let now = end;
  t.mock.method(Date, "now", () => now);
  const limits: number[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const params = new URL(input).searchParams;
    const count = Number(params.get("limit"));
    limits.push(count);
    const before = Number(params.get("endTime") ?? now);
    return Response.json({ code: 0, data: Array.from({ length: count }, (_, index) => ({
      time: before - (index + 1) * step,
      open: "98", high: "102", low: "97", close: "101", baseVol: "5",
    })) });
  });
  const query = { symbol: "ETHUSDT", timeframe: "15m" as const, limit: 3 };
  const first = await fetchBitunixKlines(query);
  assert.deepEqual(await fetchBitunixKlines(query), first);
  now += step;
  const next = await fetchBitunixKlines(query);
  assert.deepEqual(limits, [3, 2]);
  assert.deepEqual(next.slice(0, 2), first.slice(1));
  assert.equal(next.at(-1)?.time, end / 1_000);
});

test("mapped Bitunix contracts expose canonical symbols and consistent per-token values", async (t) => {
  const seen: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    seen.push(url.searchParams.get("symbol") ?? url.searchParams.get("symbols") ?? "");
    return Response.json({ code: 0, data: [{
      symbol: "1000PEPEUSDT", quote: "USDT", symbolStatus: "OPEN", time: end,
      open: "2", lastPrice: "3", close: "3", high: "4", low: "1", quoteVol: "100", baseVol: "6",
    }] });
  });
  const symbol = "PEPEUSDT";
  assert.deepEqual(await fetchBitunixUsdtSymbols(), [symbol]);
  const ticker = await bitunixMarketData.fetchTicker24h(symbol);
  const [batched] = await bitunixMarketData.fetchTickers24h([symbol]);
  assert.deepEqual(ticker, batched);
  assert.equal(ticker.symbol, symbol);
  assert.equal(ticker.lastPrice, 0.003);
  assert.equal(ticker.quoteVolume, 100);
  const [bar] = await fetchBitunixKlines({ symbol, timeframe: "15m", limit: 1, endTime: end });
  assert.equal(bar.close, ticker.lastPrice);
  assert.equal(bar.volume, 6_000);
  assert.deepEqual(seen, ["", "1000PEPEUSDT", "", "1000PEPEUSDT"]);
});

test("a retired feed is still available for a pinned setup without taking over new signals", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    code: 0,
    data: [{ symbol, time: end, open: "100", lastPrice: "110", close: "109", high: "115", low: "95", quoteVol: "5000", baseVol: "50" }],
  }));
  const sources = [{ exchange: "bitunix" as const, marketData: bitunixMarketData, pinnedOnly: true }];
  const query = { symbol, timeframe: "1H" as const, limit: 1 };
  await assert.rejects(loadMarketSnapshot(sources, query), /unavailable/);
  const snapshot = await loadMarketSnapshot(sources, query, "bitunix");
  assert.equal(snapshot.exchange, "bitunix");
  assert.equal(snapshot.candles[0].close, 109);
  assert.equal(snapshot.ticker.lastPrice, 110);
});
