import type { Candle, Timeframe } from "@/core/domain/models";
import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import { contractSymbol, priceScale } from "@/infrastructure/market-data/bitunix-client";

const intervals = { "15m": "15min", "1H": "60min", "4H": "4h", "1D": "1day" } as const;
type Reader = () => Promise<Candle | undefined>;
const readers = new Map<string, Reader>();

/** The caller checks carried opens against the adjacent REST close before publication.
 * Share the live subscription between chart polls. A closed candle or a
 * ticker alone cannot reconstruct the high/low of the forming interval. */
export function readBitunixLiveCandle(symbol: string, timeframe: Timeframe): Promise<Candle | undefined> {
  const key = `${symbol}:${timeframe}`;
  const previous = readers.get(key);
  if (previous) return previous();
  if (readers.size >= 16) return Promise.resolve(undefined);
  const venueSymbol = contractSymbol(symbol);
  const channel = `market_kline_${intervals[timeframe]}`;
  const step = TIMEFRAME_SECONDS[timeframe];
  const scale = priceScale(symbol);
  const bucket = (ms: number) => Math.floor(ms / 1_000 / step) * step;
  let socket: WebSocket;
  try { socket = new WebSocket("wss://fapi.bitunix.com/public/"); }
  catch { return Promise.resolve(undefined); }
  let latest: Candle | undefined;
  let receivedAt = 0;
  let lastTimestamp = 0;
  let pending: Promise<Candle | undefined> | undefined;
  let resolvePending: ((value?: Candle) => void) | undefined;
  let deadline: ReturnType<typeof setTimeout>;
  let idle: ReturnType<typeof setTimeout>;
  function finish(candle?: Candle) {
    clearTimeout(deadline);
    resolvePending?.(candle);
    resolvePending = undefined;
    pending = undefined;
  }
  function close() {
    if (readers.get(key) !== read) return;
    readers.delete(key);
    clearTimeout(idle);
    clearInterval(ping);
    finish();
    if (socket.readyState < WebSocket.CLOSING) socket.close();
  }
  function read() {
    clearTimeout(idle);
    idle = setTimeout(close, 12_000);
    idle.unref();
    if (latest && latest.time === bucket(Date.now()) && Date.now() - receivedAt < 2_000) {
      return Promise.resolve(latest);
    }
    if (!pending) {
      pending = new Promise<Candle | undefined>(resolve => { resolvePending = resolve; });
      deadline = setTimeout(close, 4_500);
    }
    return pending;
  }
  const ping = setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: "ping", ping: Math.floor(Date.now() / 1000) }));
  }, 15_000);
  ping.unref();
  socket.addEventListener("error", close, { once: true });
  socket.addEventListener("close", close, { once: true });
  socket.addEventListener("open", () => {
    if (readers.get(key) === read) socket.send(JSON.stringify({ op: "subscribe", args: [{ symbol: venueSymbol, ch: channel }] }));
  }, { once: true });
  socket.addEventListener("message", (event) => {
    try {
      const { ch, symbol: received, ts, data } = JSON.parse(String(event.data));
      if (ch !== channel || received !== venueSymbol || !data) return;
      const time = bucket(Number(ts));
      if (time !== bucket(Date.now()) || Number(ts) < lastTimestamp) return;
      const [open, high, low, close, volume] = [data.o, data.h, data.l, data.c, data.b].map(Number);
      if (![open, high, low, close, volume].every(Number.isFinite)
        || open <= 0 || low <= 0 || high < close || low > close || volume < 0) return;
      receivedAt = Date.now();
      lastTimestamp = Number(ts);
      latest = { time, open: open / scale, high: high / scale, low: low / scale, close: close / scale, volume: volume * scale };
      finish(latest);
    } catch {
      // Ignore subscription acknowledgements and malformed messages.
    }
  });
  readers.set(key, read);
  return read();
}
