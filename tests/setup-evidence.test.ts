import assert from "node:assert/strict";
import test from "node:test";
import { appendVerifiedMinutes, evidenceWindows, inspectHistory, verifiedHistory } from "@/core/domain/analysis/setup-evidence";
import { traceSetupLifecycle, type SetupPlan } from "@/core/domain/analysis/setup-lifecycle";
import { detectSupplyDemand, readPublishedSetup } from "@/core/domain/analysis/supply-demand";
import { TIMEFRAME_SECONDS } from "@/core/domain/market/timeframe";
import type { Candle } from "@/core/domain/models";

function bar(time: number, low = 102, high = 106, close = 104, open = 104): Candle {
  return { time, open, low, high, close, volume: 100 };
}

function aggregate(minutes: Candle[]): Candle {
  return bar(minutes[0].time, Math.min(...minutes.map(m => m.low)), Math.max(...minutes.map(m => m.high)),
    minutes.at(-1)!.close, minutes[0].open);
}

const long: SetupPlan = { entry: 100, direction: "long", target1: 110, target2: 120, stopLoss: 90 };
const before = [bar(0, 94, 99, 97, 95), bar(900, 97, 105, 104, 97)];
const start = 1800;
const published = start + 61.001;
const candles = (open: number, step = 900) => Array.from({ length: step / 60 }, (_, i) => bar(open + 60 * i));

for (const direction of ["long", "short"] as const) {
  const mirror = (n: number) => direction === "long" ? n : 200 - n;
  const plan = { direction, entry: 100, target1: mirror(110), target2: mirror(120), stopLoss: mirror(90) };
  const tape = (bars: Candle[]) => bars.map(c => direction === "long" ? c :
    { ...bar(c.time, mirror(c.high), mirror(c.low), mirror(c.close), mirror(c.open)), volume: c.volume });

  test(`${direction} unresolved publication frees a slot only past a full confirmed exit, without asserting a result`, () => {
    const minutes = candles(start);
    minutes[1] = bar(start + 60, 99);
    const coarse = [...before, aggregate(minutes)];
    const inspect = (after: Candle, evidence = minutes) =>
      inspectHistory(tape([...coarse, after]), plan, published, "15m", tape(evidence));
    const next = start + 900;
    for (const closed of [bar(next, 80, 89, 85, 88), bar(next, 121, 125, 124, 122)]) {
      assert.equal(inspect(closed), "closed-unresolved");
      assert.equal(verifiedHistory(tape([...coarse, closed]), plan, published, "15m", tape(minutes)), null);
      assert.equal(inspect(closed, minutes.slice(0, -1)), null);
      assert.equal(inspect(closed, minutes.map((b, i) => i === 5 ? { ...b, high: 130 } : b)), null);
      assert.equal(inspect({ ...closed, time: next + 900 }), null);
      assert.equal(inspect({ ...closed, volume: 0 }), null);
    }
    assert.equal(inspect(bar(next)), null);
    assert.equal(inspect(bar(next, 89, 98, 92, 96)), null);
    assert.equal(inspect(bar(next, 118, 121, 119, 119)), null);
  });

  for (const tf of ["15m", "1H", "4H"] as const) {
    test(`${tf} ${direction} verifies publication-bar entry and later targets without pre-publication wicks`, () => {
      const step = TIMEFRAME_SECONDS[tf];
      const open = step * 2;
      const pub = open + 61.001;
      const minutes = candles(open, step);
      minutes[0] = bar(open, 85, 125);
      minutes[3] = bar(open + 180, 99);
      minutes[4] = bar(open + 240, 102, 111);
      minutes[6] = bar(open + 360, 103, 121);
      const base = [{ ...before[0] }, { ...before[1], time: step }];
      const coarse = tape([...base, aggregate(minutes)]);
      assert.deepEqual(evidenceWindows(coarse, plan, pub, tf), [open]);
      const replay = verifiedHistory(coarse, plan, pub, tf, tape(minutes));
      assert.ok(replay);
      const life = traceSetupLifecycle(replay, plan, 0, mirror(104), pub);
      assert.equal(life.status, "Target 2 reached");
      assert.equal(replay[life.filledIndex!].time, open + 180);
      assert.equal(replay[life.target1Index!].time, open + 240);
      assert.equal(replay[life.target2Index!].time, open + 360);
      assert.equal(life.stopIndex, null);
      assert.equal(coarse.length, 3);
      const live = appendVerifiedMinutes(tape(base), tape(minutes.slice(0, 7)), plan, pub);
      assert.ok(live);
      assert.deepEqual(traceSetupLifecycle(live, plan, 0, mirror(104), pub), life);
    });
  }

  test(`${direction} retrieves fill inside publication bar instead of marking a crossed close Missed`, () => {
    const minutes = candles(start);
    minutes[14] = bar(start + 840, 99, 106, 99.8);
    const replay = verifiedHistory(tape([...before, aggregate(minutes)]), plan, published, "15m", tape(minutes));
    assert.ok(replay);
    const result = readPublishedSetup(replay, { ...plan, publishedAt: published, zoneBaseTime: 0,
      confidence: 70, zoneTop: 100, zoneBottom: 95 }, mirror(99.8));
    assert.equal(result.status, "Filled");
  });

  test(`${direction} distinguishes a pre-entry target from a real post-entry stop`, () => {
    for (const targetFirst of [true, false]) {
      const minutes = candles(start);
      if (targetFirst) minutes[3] = bar(start + 180, 102, 112);
      minutes[4] = bar(start + 240, 99);
      minutes[7] = bar(start + 420, 89);
      const replay = verifiedHistory(tape([...before, aggregate(minutes)]), plan, published, "15m", tape(minutes));
      assert.ok(replay);
      const life = traceSetupLifecycle(replay, plan, 0, mirror(104), published);
      assert.equal(life.status, targetFirst ? "Missed" : "Invalidated (SL hit)");
      assert.equal(life.filledIndex === null, targetFirst);
      assert.equal(life.target1Index, null);
    }
  });

  test(`${direction} resolves competing exits by minute order and defers indistinguishable exits`, () => {
    for (const offset of [-1, 0, 1]) {
      const fill = candles(start + 900);
      fill[1] = bar(start + 960, 99);
      const entry = aggregate(fill);
      const exit = start + 1800;
      const minutes = candles(exit);
      minutes[6] = bar(exit + 360, 89, offset === 0 ? 121 : 106);
      if (offset) minutes[6 + offset] = bar(exit + (6 + offset) * 60, 102, 121);
      const coarse = tape([...before, bar(start), entry, aggregate(minutes)]);
      assert.deepEqual(evidenceWindows(coarse, plan, published, "15m"), [entry.time, exit]);
      const replay = verifiedHistory(coarse, plan, published, "15m", tape([...fill, ...minutes]));
      if (offset === 0) {
        assert.equal(replay, null);
        continue;
      }
      assert.ok(replay);
      assert.equal(traceSetupLifecycle(replay, plan, 0, mirror(104), published).status,
        offset < 0 ? "Target 2 reached" : "Invalidated (SL hit)");
    }
  });

  test(`${direction} a stop wick in a gap-open fill minute needs finer evidence`, () => {
    const minutes = candles(start);
    minutes[3] = bar(start + 180, 89, 104, 103, 94);
    const coarse = tape([...before, aggregate(minutes)]);
    assert.equal(verifiedHistory(coarse, plan, published, "15m", tape(minutes)), null);
    assert.equal(appendVerifiedMinutes(tape(before), tape(minutes), plan, published), null);
    minutes[3].open = 104;
    const clear = verifiedHistory(coarse, plan, published, "15m", tape(minutes));
    assert.ok(clear);
    assert.equal(traceSetupLifecycle(clear, plan, 0, mirror(104), published).status, "Invalidated (SL hit)");
  });

  test(`${direction} gap through entry stays cancelled after coarse candle closes`, () => {
    const base = tape([...before, bar(start)]);
    const minutes = candles(start + 900);
    minutes[2] = bar(start + 1020, 96, 99, 98, 97);
    minutes[3] = bar(start + 1080, 98, 105, 104, 98);
    const live = appendVerifiedMinutes(base, tape(minutes), plan, published);
    const closed = verifiedHistory([...base, ...tape([aggregate(minutes)])], plan, published, "15m", tape(minutes));
    for (const replay of [live, closed]) {
      assert.ok(replay);
      assert.equal(traceSetupLifecycle(replay, plan, 0, mirror(104), published).status, "Missed");
    }
  });
}

test("neither incomplete evidence nor an ambiguous minute can produce an outcome", () => {
  const minutes = candles(start);
  minutes[3] = bar(start + 180, 99);
  const coarse = [...before, aggregate(minutes)];
  for (const invalid of [minutes.slice(1), minutes.slice(0, -1), [...minutes, minutes[0]],
    minutes.map((m, i) => i === 5 ? { ...m, high: 107 } : m),
    minutes.map((m, i) => i === 5 ? { ...m, close: NaN } : m),
  ]) assert.equal(verifiedHistory(coarse, long, published, "15m", invalid), null);
  assert.equal(verifiedHistory([...before, bar(2700)], long, published, "15m", []), null);
  assert.equal(appendVerifiedMinutes(before, [minutes[0], minutes[2]], long, published), null);
  for (const minute of [bar(start + 60, 99), bar(start + 180, 99, 111)]) {
    const ambiguous = minutes.map(m => m.time === minute.time ? minute : m);
    assert.equal(verifiedHistory([...before, aggregate(ambiguous)], long, published, "15m", ambiguous), null);
    assert.equal(appendVerifiedMinutes(before, ambiguous, long, published), null);
  }
});

test("the last closed price before publication cannot cancel a new order", () => {
  const coarse = [...before, bar(start, 99, 107, 99)];
  const pub = start + 900.01;
  assert.deepEqual(evidenceWindows(coarse, long, pub, "15m"), []);
  assert.equal(verifiedHistory(coarse, long, pub, "15m", []), coarse);
  assert.equal(traceSetupLifecycle(coarse, long, 0, 99, pub).status, "Limit Order");
  assert.equal(readPublishedSetup(coarse, { ...long, publishedAt: pub, zoneBaseTime: 0, zoneBottom: 95,
    zoneTop: 100, confidence: 70 }, 99).status, "Limit Order");
});

test("a retired base does not suppress a fresh overlapping signal", () => {
  const tape = Array.from({ length: 42 }, (_, i) => bar(i * 900, 99, 101, 100, 100));
  tape[18] = bar(18 * 900, 99, 105, 104, 100);
  tape[39] = bar(39 * 900, 99, 103, 102.5, 100);
  tape[40] = bar(40 * 900, 102, 103, 102.1, 102.5);
  tape[41] = bar(41 * 900, 102, 103, 102.6, 102.2);
  const options = {
    pendingOnly: true,
    excludeZone: (side: string, time: number) => side === "long" && time === tape[16].time,
  };
  const { setup } = detectSupplyDemand(tape, options);
  assert.equal(setup?.zone.baseTime, tape[37].time);
  assert.equal(setup?.status, "Limit Order");
  assert.ok(!detectSupplyDemand(tape, { ...options, canPublish: () => false }).setup);
});

test("a carried open cannot fill a limit across a gap or validate a mismatched price", () => {
  const tail = [bar(start, 97, 99, 98, 104)];
  const tape = appendVerifiedMinutes(before, tail, long, start);
  assert.ok(tape);
  assert.equal(traceSetupLifecycle(tape, long, 0, 98, start).status, "Missed");
  assert.equal(appendVerifiedMinutes(before, [bar(start, 97, 99, 98, 105)], long, start), null);
  assert.equal(appendVerifiedMinutes(before, [bar(start, 97, 99, 100, 104)], long, start), null);
  const minutes = candles(start);
  minutes[2] = bar(start + 120, 99, 103, 102, 104);
  const coarse = [...before, aggregate(minutes)];
  assert.ok(verifiedHistory(coarse, long, start, "15m", minutes));
  minutes[2].open = 105;
  assert.equal(verifiedHistory(coarse, long, start, "15m", minutes), null);
});
