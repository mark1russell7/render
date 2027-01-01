import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import * as fc from "fast-check";
import { fakeClock } from "@mark1russell7/algebra/clock";
import { seedOf } from "@mark1russell7/rigor-generators";
import { FakeDocument, type FakeNode } from "../../test/dom.ts";
import { ATTR_LIVE_OUTCOME, LIVE_ATTRIBUTE, LIVE_GAP_MS, LIVE_METRICS, liveGate, liveRegion } from "./live.ts";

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

  it("does not replace an error that waits with a routine word of the same gap, and writes the word after the error", () => {
    const { clock, writes, gate } = gateOnClock(1000);
    gate.say("Requests: 43");
    gate.say("The read failed.", "error");
    gate.say("Requests: 44");
    gate.say("Requests: 45", "routine");
    clock.tick(1000);
    expect(writes.at(-1)).toEqual({ at: 1000, words: "The read failed." });
    clock.tick(1000);
    expect(writes).toEqual([
      { at: 0, words: "Requests: 43" },
      { at: 1000, words: "The read failed." },
      { at: 2000, words: "Requests: 45" },
    ]);
    expect(clock.pending).toBe(0);
  });

  it("writes an error before the routine words that waited, and only the newest error of a gap", () => {
    const { clock, writes, gate } = gateOnClock(1000);
    gate.say("one");
    gate.say("two");
    gate.say("first error", "error");
    gate.say("second error", "error");
    clock.tick(2000);
    expect(writes.map((w) => w.words)).toEqual(["one", "second error", "two"]);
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

  it("keeps the gap when a timer of the clock ends too early", () => {
    const clock = fakeClock(0);
    const writes: { at: number; words: string }[] = [];
    // A browser can end a timer before its time, by its own clock. Here each long timer ends 10 ms too early.
    const early = { now: () => clock.now(), after: (ms: number, run: () => void) => clock.after(ms > 10 ? ms - 10 : ms, run) };
    const gate = liveGate((words) => writes.push({ at: clock.now(), words }), 1000, early);
    gate.say("one");
    gate.say("two");
    clock.tick(990);
    expect(writes).toEqual([{ at: 0, words: "one" }]);
    clock.tick(10);
    expect(writes).toEqual([
      { at: 0, words: "one" },
      { at: 1000, words: "two" },
    ]);
  });

  it("refuses a gap that is not a finite number of 0 or more", () => {
    expect(() => liveGate(() => undefined, -1)).toThrow(RangeError);
    expect(() => liveGate(() => undefined, Number.NaN)).toThrow(RangeError);
  });

  it("keeps the gap, and writes the newest error before a routine word that came with it", async () => {
    const step = fc.record({ wait: fc.integer({ min: 0, max: 3000 }), priority: fc.constantFrom("routine" as const, "error" as const) });
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 2500 }), fc.array(step, { minLength: 1, maxLength: 30 }), (gapMs, steps) => {
        const { clock, writes, gate } = gateOnClock(gapMs);
        steps.forEach(({ wait, priority }, i) => {
          clock.tick(wait);
          gate.say(`${priority} ${String(i)}`, priority);
        });
        clock.tick(2 * gapMs + 2);
        for (let i = 1; i < writes.length; i += 1) expect((writes[i]?.at ?? 0) - (writes[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(gapMs);
        // The newest words of each priority are not lost: routine words do not replace an error.
        const newest = (["error", "routine"] as const).flatMap((priority) => {
          const at = steps.findLastIndex((s) => s.priority === priority);
          return at < 0 ? [] : [`${priority} ${String(at)}`];
        });
        expect(writes.map((w) => w.words)).toEqual(expect.arrayContaining(newest));
        expect(clock.pending).toBe(0);
      }),
      { seed: seedOf("render-page: live gate priority"), numRuns: 300 },
    );
  });

  it("keeps the gap between two writes, writes only words that came, in order, and writes the last words", async () => {
    const step = fc.record({ wait: fc.integer({ min: 0, max: 3000 }), words: fc.string({ minLength: 1, maxLength: 4 }).filter((w) => w.trim() !== "") });
    await fc.assert(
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

  it("counts announcements, not words, and counts each one that waits at a stop", async () => {
    const { gate } = gateOnClock(1000);
    gate.say("three words here");
    gate.say("an error", "error");
    gate.say("a count");
    gate.stop();
    const found = (await capture.metricReader.collect()).resourceMetrics.scopeMetrics.flatMap((scope) => scope.metrics).find((metric) => metric.descriptor.name === LIVE_METRICS.words);
    expect(found?.descriptor.unit).toBe("{announcement}");
    expect(Object.fromEntries((found?.dataPoints ?? []).map((point) => [String(point.attributes[ATTR_LIVE_OUTCOME]), point.value]))).toEqual({ said: 1, dropped: 2 });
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

describe("the live region", () => {
  /** A region in a false document, on a fake clock, with the text of the region. */
  const region = (parent?: FakeNode) => {
    const document = new FakeDocument();
    const clock = fakeClock(0);
    const live = liveRegion({ document: document as unknown as Document, clock, gapMs: 1000, ...(parent === undefined ? {} : { parent: parent as unknown as Element }) });
    const element = live.element as unknown as FakeNode;
    const text = () => element.children.map((c) => `${c.tag} ${c.textContent}`);
    return { document, clock, live, element, text };
  };

  it("is a polite status in the body, hidden from the eye by its style object", () => {
    const { document, element } = region();
    expect(document.body.children).toEqual([element]);
    expect(Object.fromEntries(element.attributes)).toEqual({ [LIVE_ATTRIBUTE]: "", role: "status", "aria-live": "polite", "aria-atomic": "true" });
    expect(element.style.cssText).toContain("clip-path: inset(50%)");
  });

  it("writes each text as a new text node, with the rate limit of its gap, and stops at its removal", () => {
    const { document, clock, live, element, text } = region();
    live.announce("Requests: 43");
    const first = element.children[0];
    expect(text()).toEqual(["#text Requests: 43"]);
    live.announce("Requests: 44");
    live.announce("Requests: 43");
    clock.tick(1000);
    expect(text()).toEqual(["#text Requests: 43"]);
    expect(element.children[0]).not.toBe(first);
    live.announce("Requests: 45");
    live.remove();
    clock.tick(5000);
    live.announce("Requests: 46");
    expect(document.body.children).toEqual([]);
    expect(text()).toEqual(["#text Requests: 43"]);
    expect(clock.pending).toBe(0);
  });

  it("keeps the priority of the words", () => {
    const { clock, live, text } = region();
    live.announce("Requests: 43");
    live.announce("The read failed.", "error");
    live.announce("Requests: 44");
    clock.tick(1000);
    expect(text()).toEqual(["#text The read failed."]);
  });

  it("goes in the parent of the options", () => {
    const document = new FakeDocument();
    const main = document.createElement("main");
    const { element } = region(main);
    expect(main.children).toEqual([element]);
  });

  it("waits on the clock of the platform when the options give no clock", async () => {
    const writes: string[] = [];
    const done = new Promise<void>((resolve) => {
      const gate = liveGate((words) => {
        writes.push(words);
        if (words === "two") resolve();
      }, 5);
      gate.say("one");
      gate.say("two");
    });
    const stopped = liveGate((words) => writes.push(words), 5);
    stopped.say("three");
    stopped.say("four");
    stopped.stop();
    await done;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(writes).toEqual(["one", "three", "two"]);
  });
});
