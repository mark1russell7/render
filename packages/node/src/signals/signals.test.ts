import { createEnvironmentInjector, Injector, ɵChangeDetectionScheduler, ɵEffectScheduler, ɵINJECTOR_SCOPE, type EnvironmentInjector } from "@angular/core";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as angular from "./angular.ts";
import * as preact from "./preact.ts";

/** The type of the shared interface: the entry of preact has its own types, and the entry of Angular satisfies them. */
type Entry = typeof preact;

/** The root of Angular that a boot binds, with no app: the scheduler of the effects is in the scope `root`. */
const root = createEnvironmentInjector(
  [
    { provide: ɵINJECTOR_SCOPE, useValue: "root" },
    { provide: ɵChangeDetectionScheduler, useValue: { notify: () => undefined, runningTick: false } },
  ],
  Injector.NULL as unknown as EnvironmentInjector,
);

/** The injector that a boot gives to the entry. */
const injector = root.get(Injector);

/**
 * The contract has one table. A difference between the libraries is a value of this table, and the README names it.
 * `firstPassAtOnce` tells if an effect runs in the call that makes it. `passesOfTwoWrites` is the count of the passes after two writes of one action.
 */
const ENTRIES = [
  { name: "angular", kit: angular as unknown as Entry, flush: (): void => root.get(ɵEffectScheduler).flush(), firstPassAtOnce: false, passesOfTwoWrites: 1 },
  { name: "preact", kit: preact, flush: (): void => undefined, firstPassAtOnce: true, passesOfTwoWrites: 2 },
] as const;

it("an owned effect of Angular before the boot throws an error with the cause", async () => {
  vi.resetModules();
  const fresh = await import("./angular.ts");
  expect(() => fresh.ownedEffect(() => undefined)).toThrow("bindEffectRoot");
});

describe.each(ENTRIES)("the values of the entry $name", ({ kit }) => {
  it("a signal has a callable read, a set and an update", () => {
    const s = kit.signal(1);
    s.set(2);
    s.update((v) => v + 1);
    expect(s()).toBe(3);
  });

  it("a computed keeps its reference while the equality holds", () => {
    const s = kit.signal({ n: 1, tag: "a" });
    const c = kit.computed(() => ({ n: s().n }), { equal: (a, b) => a.n === b.n });
    const first = c();
    s.set({ n: 1, tag: "b" });
    expect(c()).toBe(first);
    s.set({ n: 2, tag: "b" });
    expect(c().n).toBe(2);
  });

  it("an untracked read in a computed adds no dependency", () => {
    const tracked = kit.signal(1);
    const hidden = kit.signal(10);
    let runs = 0;
    const c = kit.computed(() => {
      runs++;
      return tracked() + kit.untracked(() => hidden());
    });
    expect(c()).toBe(11);
    hidden.set(20);
    expect([c(), runs]).toEqual([11, 1]);
  });

  it("isSignal knows its own values, and no plain function", () => {
    expect([kit.signal(0), kit.computed(() => 0), kit.signal(0).asReadonly()].map(kit.isSignal)).toEqual([true, true, true]);
    expect([() => 0, 1, undefined, null, {}].map(kit.isSignal)).toEqual([false, false, false, false, false]);
  });
});

describe.each(ENTRIES)("the owned effects of the entry $name", ({ kit, flush, firstPassAtOnce, passesOfTwoWrites }) => {
  beforeAll(() => {
    angular.bindEffectRoot(injector);
    preact.bindEffectRoot(injector);
  });

  it("an effect runs again after a change, and stops after destroy", () => {
    const s = kit.signal(0);
    const seen: number[] = [];
    const run = kit.ownedEffect(() => void seen.push(s()));
    expect(seen, "the first pass at once").toEqual(firstPassAtOnce ? [0] : []);
    flush();
    s.set(1);
    flush();
    run.destroy();
    s.set(2);
    flush();
    expect(seen).toEqual([0, 1]);
  });

  it("a function that the body returns is no cleanup", () => {
    const s = kit.signal(0);
    let cleanups = 0;
    const body = (): (() => void) => {
      s();
      return () => {
        cleanups++;
      };
    };
    const run = kit.ownedEffect(body);
    flush();
    s.set(1);
    flush();
    run.destroy();
    expect(cleanups).toBe(0);
  });

  it("the last pass after two writes of one action sees both writes", () => {
    const [a, b] = [kit.signal(0), kit.signal(0)];
    const seen: string[] = [];
    const run = kit.ownedEffect(() => void seen.push(`${String(a())}${String(b())}`));
    flush();
    a.set(1);
    b.set(1);
    flush();
    run.destroy();
    expect(seen).toHaveLength(1 + passesOfTwoWrites);
    expect(seen.at(-1)).toBe("11");
  });

  it("a body can write another signal, and update a signal without a dependency on it", () => {
    const [s, copy, count] = [kit.signal(1), kit.signal(0), kit.signal(0)];
    const run = kit.ownedEffect(() => {
      copy.set(s());
      count.update((n) => n + 1);
    });
    flush();
    s.set(5);
    flush();
    run.destroy();
    expect([copy(), count()]).toEqual([5, 2]);
  });

  it("a read-only view has the value and its changes, and no write", () => {
    const s = kit.signal(1);
    const view = s.asReadonly();
    const seen: number[] = [];
    const run = kit.ownedEffect(() => void seen.push(view()));
    flush();
    s.set(2);
    flush();
    run.destroy();
    expect(seen).toEqual([1, 2]);
    expect(["set" in view, "update" in view]).toEqual([false, false]);
    expect(s.asReadonly()).toBe(view);
  });

  it("a write of an equal value starts no pass", () => {
    const s = kit.signal({ n: 1 }, { equal: (x, y) => x.n === y.n });
    let passes = 0;
    const run = kit.ownedEffect(() => {
      s();
      passes++;
    });
    flush();
    s.set({ n: 1 });
    flush();
    run.destroy();
    expect(passes).toBe(1);
  });
});

it("the two entries give equal values after each list of writes", async () => {
  const write = fc.record({ to: fc.nat(2), value: fc.integer({ min: -9, max: 9 }), add: fc.boolean() });
  /** This function gives what a reader sees after each write: a sum with a diamond, a view and the last pass of an effect. */
  const trace = ({ kit, flush }: (typeof ENTRIES)[number], writes: readonly { to: number; value: number; add: boolean }[]): unknown[] => {
    const cells = [0, 1, 2].map((n) => kit.signal(n));
    const left = kit.computed(() => cells[0]!() + cells[1]!());
    const right = kit.computed(() => cells[1]!() * cells[2]!());
    const sum = kit.computed(() => left() - right());
    const view = cells[1]!.asReadonly();
    let last: number | undefined;
    const run = kit.ownedEffect(() => void (last = sum()));
    const seen = writes.map(({ to, value, add }) => {
      if (add) cells[to]!.update((v) => v + value);
      else cells[to]!.set(value);
      flush();
      return [sum(), view(), last];
    });
    run.destroy();
    return seen;
  };
  angular.bindEffectRoot(injector);
  await fc.assert(
    fc.property(fc.array(write, { maxLength: 12 }), (writes) => {
      expect(trace(ENTRIES[0], writes)).toEqual(trace(ENTRIES[1], writes));
    }),
  );
});
