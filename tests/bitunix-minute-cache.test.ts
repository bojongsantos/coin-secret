import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { fetchBitunixMinutes } from "@/infrastructure/market-data/bitunix-client";

const base = Date.UTC(2027, 0, 2, 8) / 1000;
const hour = base + 3 * 3600;
const quarter = hour + 45 * 60;
const end = quarter + 4 * 60;

function venue(t: TestContext, carried?: () => number) {
  const requests: number[] = [];
  t.mock.method(Date, "now", () => (end + 60) * 1000);
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const params = new URL(input).searchParams;
    assert.equal(params.get("interval"), "1m");
    const count = Number(params.get("limit"));
    const until = Number(params.get("endTime"));
    requests.push(count);
    return Response.json({ code: 0, data: Array.from({ length: count }, (_, i) => {
      const time = until - (i + 1) * 60_000;
      const gap = time === hour * 1000 && carried;
      return { time, open: gap ? gap() : 104, low: gap ? 105 : 102, high: 107,
        close: gap ? 106 : 104, baseVol: time / 1000 };
    }) });
  });
  return requests;
}

test("one new closed minute advances all three timeframes without losing the 4H prefix", async t => {
  const requests = venue(t);
  const symbol = "BTCUSDT";
  const first = await fetchBitunixMinutes(symbol, hour, end);
  assert.deepEqual(await fetchBitunixMinutes(symbol, quarter, end), first.slice(-4));
  const old = await fetchBitunixMinutes(symbol, base, end);
  assert.equal(old.length, 229);
  assert.deepEqual(requests, [49, 200, 29]);

  const current = await fetchBitunixMinutes(symbol, hour, end + 60);
  assert.deepEqual(await fetchBitunixMinutes(symbol, quarter, end + 60), current.slice(-5));
  const extended = await fetchBitunixMinutes(symbol, base, end + 60);
  assert.deepEqual(extended, [...old, current.at(-1)]);
  assert.deepEqual(extended.map(c => c.time), Array.from({ length: 230 }, (_, i) => base + 60 * i));
  assert.deepEqual(requests, [49, 200, 29, 1]);
  await assert.rejects(fetchBitunixMinutes(symbol, quarter, end + 120), /Invalid minute window/);
});

test("concurrent subsets share one scan read but another symbol keeps its own evidence", async t => {
  const requests = venue(t);
  const signal = new AbortController().signal;
  const [wide, narrow, duplicate, scaled] = await Promise.all([
    fetchBitunixMinutes("ETHUSDT", hour, end, signal),
    fetchBitunixMinutes("ETHUSDT", quarter, end - 60, signal),
    fetchBitunixMinutes("ETHUSDT", hour, end, signal),
    fetchBitunixMinutes("PEPEUSDT", quarter, end, signal),
  ]);
  assert.deepEqual(narrow, wide.slice(-4, -1));
  assert.deepEqual(duplicate, wide);
  assert.equal(scaled.at(-1)?.close, 0.104);
  assert.equal(wide.at(-1)?.close, 104);
  assert.deepEqual(requests, [49, 4]);
});

test("cancelling a scan cannot cancel a second scan for the same symbol", async t => {
  venue(t);
  const first = new AbortController();
  const cancelled = fetchBitunixMinutes("SOLUSDT", hour, end, first.signal);
  const joined = fetchBitunixMinutes("SOLUSDT", quarter, end, first.signal);
  const independent = fetchBitunixMinutes("SOLUSDT", quarter, end, new AbortController().signal);
  first.abort();
  for (const read of [cancelled, joined]) await assert.rejects(read, { name: "AbortError" });
  assert.equal((await independent).length, 4);
  await assert.rejects(fetchBitunixMinutes("SOLUSDT", quarter, end, first.signal), { name: "AbortError" });
});

for (const carried of [104, 101]) {
  test(`a reused carried open of ${carried} is checked against the prefix close of 104`, async t => {
    const requests = venue(t, () => carried);
    const symbol = carried === 104 ? "DOGEUSDT" : "ENAUSDT";
    const prefix = await fetchBitunixMinutes(symbol, base, hour);
    const tail = await fetchBitunixMinutes(symbol, hour, hour + 60);
    assert.equal(tail[0].open, carried);
    assert.equal(tail[0].low, 105);
    const full = await fetchBitunixMinutes(symbol, base, hour + 60);
    assert.deepEqual(full, carried === 104 ? [...prefix, ...tail] : []);
    assert.deepEqual(await fetchBitunixMinutes(symbol, base, hour), prefix);
    assert.deepEqual(requests, carried === 104 ? [180, 1] : [180, 1, 1]);
  });
}

test("a corrected suffix recovers an incompatible cached seam without refetching the prefix", async t => {
  let carried = 101;
  const requests = venue(t, () => carried);
  const symbol = "XRPUSDT";
  const prefix = await fetchBitunixMinutes(symbol, base, hour);
  await fetchBitunixMinutes(symbol, hour, hour + 60);
  carried = 104;
  const full = await fetchBitunixMinutes(symbol, base, hour + 60);
  assert.deepEqual(full.slice(0, -1), prefix);
  assert.equal(full.at(-1)?.open, 104);
  assert.equal(full.at(-1)?.low, 105);
  assert.deepEqual(requests, [180, 1, 1]);
});
