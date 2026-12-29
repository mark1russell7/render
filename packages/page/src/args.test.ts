import type { Json } from "@mark1russell7/coeval";
import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { jsonProblems, plainData, storedPointer } from "./args.ts";

const RUNS = { seed: seedOf("render-page/args"), numRuns: 200 };
const NONE = { envelopes: "none", state: new Set<string>() } as const;

/** JSON data with many records that have the form of an envelope. */
const anyData: fc.Arbitrary<Json> = fc.letrec<{ data: Json }>((tie) => ({
  data: fc.oneof(
    { maxDepth: 4 },
    fc.constantFrom<Json>(null, true, 3, "x"),
    fc.array(tie("data"), { maxLength: 3 }),
    fc.record({ type: fc.constantFrom("lit", "ref", "cpu"), value: tie("data") }),
    fc.dictionary(fc.constantFrom("a", "b/c", "~"), tie("data"), { maxKeys: 3 }),
  ),
})).data;

describe("the plain data of a literal document", () => {
  it("gives back each JSON value that a literal document holds, at each place", async () => {
    await fc.assert(
      fc.property(anyData, (data) => {
        const stored = { rows: [{ type: "lit", value: data }] };
        expect(jsonProblems(stored, [], NONE)).toEqual([]);
        expect(plainData(stored)).toEqual({ rows: [data] });
      }),
      RUNS,
    );
  });

  it("keeps the same object when the data has no literal document", () => {
    const rows = { rows: [{ id: "a" }, { type: "cpu", value: 3, unit: "%" }] };
    expect(plainData(rows)).toBe(rows);
  });

  it("gives the place in the stored value for a pointer in the plain data", () => {
    const stored = { "b/c": [{ id: 1 }, { type: "lit", value: { type: "lit", value: 2 } }] };
    expect(storedPointer(stored, "/b~1c/1/value")).toBe("/b~1c/1/value/value");
    expect(storedPointer(stored, "/b~1c/0/id")).toBe("/b~1c/0/id");
    expect(storedPointer(stored, "/none/x")).toBe("/none/x");
    expect(storedPointer({ type: "lit", value: 1 }, "")).toBe("/value");
  });
});
