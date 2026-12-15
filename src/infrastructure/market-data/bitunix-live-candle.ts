import type { Candle, Timeframe } from "@/core/domain/models";
import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import { contractSymbol, priceScale } from "@/infrastructure/market-data/bitunix-client";

const intervals = { "15m": "15min", "1H": "60min", "4H": "4h", "1D": "1day" } as const;
const readings = new Map<string, Promise<Candle | undefined>>();

export function readBitunixLiveCandle(symbol: string, timeframe: Timeframe): Promise<Candle | undefined> {
  const key = `${symbol}:${timeframe}`;
  const previous = readings.get(key);
  if (previous) return previous;
  if (readings.size >= 16) return Promise.resolve(undefined);
  const venueSymbol = contractSymbol(symbol);
  const channel = `market_kline_${intervals[timeframe]}`;
  const step = TIMEFRAME_SECONDS[timeframe];
  const scale = priceScale(symbol);
  const reading = new Promise<Candle | undefined>((resolve) => {
    const socket = new WebSocket("wss://fapi.bitunix.com/public/");
    const finish = (candle?: Candle) => {
      clearTimeout(timeout);
      if (socket.readyState < WebSocket.CLOSING) socket.close();
      resolve(candle);
    };
    const timeout = setTimeout(finish, 3_500);
    socket.addEventListener("error", () => finish(), { once: true });
    socket.addEventListener("close", () => finish(), { once: true });
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ op: "subscribe", args: [{ symbol: venueSymbol, ch: channel }] }));
    }, { once: true });
    socket.addEventListener("message", (event) => {
      try {
        const { ch, symbol: received, ts, data } = JSON.parse(String(event.data));
        if (ch !== channel || received !== venueSymbol || !data) return;
        const time = Math.floor(Number(ts) / 1_000 / step) * step;
        if (time !== Math.floor(Date.now() / 1_000 / step) * step) return;
        const [open, high, low, close, volume] = [data.o, data.h, data.l, data.c, data.b].map(Number);
        if (![open, high, low, close, volume].every(Number.isFinite)
          || low <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || volume < 0) return;
        finish({ time, open: open / scale, high: high / scale, low: low / scale, close: close / scale, volume: volume * scale });
      } catch {
        // Ignore subscription acknowledgements and malformed messages.
      }
    });
  }).catch(() => undefined);
  readings.set(key, reading);
  void reading.then(() => setTimeout(() => readings.delete(key), 2_000));
  return reading;
}
