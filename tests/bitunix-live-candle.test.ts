import test from "node:test";
import assert from "node:assert/strict";
import { readBitunixLiveCandle } from "@/infrastructure/market-data/bitunix-live-candle";

test("chart polls share an active Bitunix stream without carrying old bars into a new interval", async t => {
  const sockets: Socket[] = [];
  class Socket extends EventTarget {
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    readyState = 1;
    messages: string[] = [];
    constructor() { super(); sockets.push(this); }
    send(value: string) { this.messages.push(value); }
    close() { this.readyState = 3; this.dispatchEvent(new Event("close")); }
    push(price: number, ts = Date.now(), symbol = "1000BONKUSDT", open = 2) {
      const frame = { ch: "market_kline_15min", symbol, ts, data: { o: open, h: 4, l: 1, c: price, b: 5 } };
      this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(frame) }));
    }
  }
  const previous = globalThis.WebSocket;
  Object.assign(globalThis, { WebSocket: Socket });
  t.after(() => { for (const s of sockets) s.close(); globalThis.WebSocket = previous; });
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_799_500 });
  const read = () => readBitunixLiveCandle("BONKUSDT", "15m");
  const first = read();
  assert.equal(read(), first);
  const s = sockets[0];
  s.dispatchEvent(new Event("open"));
  assert.deepEqual(JSON.parse(s.messages[0]).args, [{ symbol: "1000BONKUSDT", ch: "market_kline_15min" }]);
  s.push(3);
  assert.equal((await first)?.close, 0.003);
  t.mock.timers.tick(600);
  const next = read();
  s.push(2, 1_799_999);
  s.push(2, Date.now(), "BTCUSDT");
  s.push(5);
  s.push(4);
  assert.equal((await next)?.close, 0.004);
  for (let i = 0; i < 4; i++) {
    t.mock.timers.tick(4_000);
    s.push(3);
    s.push(1, Date.now() - 50);
    assert.equal((await read())?.close, 0.003);
  }
  assert.equal(sockets.length, 1);
  assert.equal(JSON.parse(s.messages[1]).op, "ping");
  t.mock.timers.tick(12_000);
  assert.equal(s.readyState, 3);
  const stalled = read();
  assert.equal(sockets.length, 2);
  t.mock.timers.tick(4_500);
  assert.equal(await stalled, undefined);
  const fresh = read();
  // A carried open reaches the route for validation against its REST predecessor.
  sockets[2].push(1, Date.now(), "1000BONKUSDT", 0);
  sockets[2].push(2, Date.now(), "1000BONKUSDT", 5);
  const candidate = await fresh;
  assert.equal(candidate?.open, 0.005);
  assert.equal(candidate?.high, 0.004);
  assert.equal(candidate?.close, 0.002);
  t.mock.timers.tick(3_000);
  const waiting = read();
  sockets[2].dispatchEvent(new Event("error"));
  assert.equal(await waiting, undefined);
  assert.equal(sockets[2].readyState, 3);
});
