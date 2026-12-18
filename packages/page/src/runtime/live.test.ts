import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import * as fc from "fast-check";
import { fakeClock } from "@mark1russell7/algebra/clock";
import { seedOf } from "@mark1russell7/rigor-generators";
import { ATTR_LIVE_OUTCOME, LIVE_GAP_MS, LIVE_METRICS, liveGate } from "./live.ts";

/** A gate on a fake clock, with the time and the words of each write. */
const gateOnClock = (gapMs = LIVE_GAP_MS) => {
  const clock = fakeClock(0);
  const writes: { at: number; words: string }[] = [];
  const gate = liveGate((words) => writes.push({ at: clock.now(), words }), gapMs, clock);
  return { clock, writes, gate };
};

describe("the rate limit of the live region", () => {
  it("writes the first words at once, and only the newest words of a gap at its end", () => {
    const { clock, writes, gate } = gateOnClock(1000);
    gate.say("one");
    clock.tick(100);
    gate.say("two");
    gate.say("three");
    expect(writes).toEqual([{ at: 0, words: "one" }]);
    clock.tick(900);
    expect(writes).toEqual([
      { at: 0, words: "one" },
      { at: 1000, words: "three" },
    ]);
    expect(clock.pending).toBe(0);
  });

  it("ignores empty words, and writes nothing after a stop", () => {
    const { clock, writes, gate } = gateOnClock(1000);
    gate.say("  ");
    gate.say("one");
    gate.say("two");
    gate.stop();
    clock.tick(5000);
    gate.say("three");
    expect(writes).toEqual([{ at: 0, words: "one" }]);
    expect(clock.pending).toBe(0);
  });

  it("refuses a gap that is not a finite number of 0 or more", () => {
    expect(() => liveGate(() => undefined, -1)).toThrow(RangeError);
    expect(() => liveGate(() => undefined, Number.NaN)).toThrow(RangeError);
  });

  it("keeps the gap between two writes, writes only words that came, in order, and writes the last words", () => {
    const step = fc.record({ wait: fc.integer({ min: 0, max: 3000 }), words: fc.string({ minLength: 1, maxLength: 4 }).filter((w) => w.trim() !== "") });
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2500 }), fc.array(step, { minLength: 1, maxLength: 30 }), (gapMs, steps) => {
        const { clock, writes, gate } = gateOnClock(gapMs);
        const said: string[] = [];
        for (const { wait, words } of steps) {
          clock.tick(wait);
          gate.say(words);
          said.push(words);
        }
        clock.tick(gapMs + 1);
        // The rate limit: two writes have the gap between them.
        for (let i = 1; i < writes.length; i += 1) expect((writes[i]?.at ?? 0) - (writes[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(gapMs);
        // Each write is words that came, in the order that they came.
        let from = 0;
        for (const { words } of writes) {
          const at = said.indexOf(words, from);
          expect(at).toBeGreaterThanOrEqual(from);
          from = at + 1;
        }
        // The newest words are not lost.
        expect(writes.at(-1)?.words).toBe(said.at(-1));
        expect(clock.pending).toBe(0);
      }),
      { seed: seedOf("render-page: live gate"), numRuns: 300 },
    );
  });
});

describe("the telemetry of the live region", () => {
  let capture: OwnSdkTelemetryCapture;
  let unregister: () => void;

  beforeEach(() => {
    capture = captureTelemetry();
    unregister = capture.register();
  });

  afterEach(async () => {
    unregister();
    await capture.shutdown();
  });

  /** This function gives the outcomes of the words that the metric points name, in order. */
  const outcomes = async (): Promise<string[]> =>
    (await capture.metricPoints())
      .filter((p) => p.name === LIVE_METRICS.words)
      .map((p) => String(p.attributes[ATTR_LIVE_OUTCOME]))
      .toSorted((a, b) => a.localeCompare(b));

  it("counts the words by their end: said at once, waited to the end of a gap, replaced, or dropped at a stop", async () => {
    const { clock, gate } = gateOnClock(1000);
    gate.say("one");
    gate.say("two");
    gate.say("three");
    clock.tick(1000);
    gate.say("four");
    gate.stop();
    expect(await outcomes()).toEqual(["dropped", "replaced", "said", "waited"]);
  });

  it("counts only said words when the words come slower than the gap", async () => {
    const { clock, gate } = gateOnClock(1000);
    gate.say("one");
    clock.tick(1000);
    gate.say("two");
    gate.stop();
    expect(await outcomes()).toEqual(["said"]);
  });
});
