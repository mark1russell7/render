import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { seedOf } from "@mark1russell7/rigor-generators";
import { tabKeyTarget } from "./layout.ts";

describe("the keys of a tab list", () => {
  it.each([
    ["ArrowRight", 0, 3, 1],
    ["ArrowRight", 2, 3, 0],
    ["ArrowLeft", 0, 3, 2],
    ["ArrowLeft", 2, 3, 1],
    ["Home", 2, 3, 0],
    ["End", 0, 3, 2],
    ["Enter", 1, 3, undefined],
    ["ArrowDown", 1, 3, undefined],
    ["ArrowRight", 0, 0, undefined],
  ])("%s from the tab %i of %i goes to %s", (key, index, count, target) => {
    expect(tabKeyTarget(key, index, count)).toBe(target);
  });

  it("stays in the list, and the right arrow then the left arrow comes back", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }).chain((count) => fc.tuple(fc.constant(count), fc.integer({ min: 0, max: count - 1 }))), fc.constantFrom("ArrowRight", "ArrowLeft", "Home", "End"), ([count, index], key) => {
        const next = tabKeyTarget(key, index, count);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(count);
        expect(tabKeyTarget("ArrowLeft", tabKeyTarget("ArrowRight", index, count) ?? -1, count)).toBe(index);
      }),
      { seed: seedOf("render-page: tab keys") },
    );
  });
});
