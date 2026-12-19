import { describe, expect, it } from "vitest";
import { BLOCKS, MODULES } from "./loader-page.ts";
import { BUDGET_MS, IMPORT_MEASURE, loaderVerdict, RUNS, TIME_MEASURE } from "./loader-verdict.ts";

const AT = "2026-12-19T00:00:00.000Z";
const run = (ms: number, imports: number, count = RUNS) => loaderVerdict({ times: Array.from({ length: count }, () => ms), imports: Array.from({ length: count }, () => imports), commit: "test", at: AT });
const outcome = (verdict: ReturnType<typeof loaderVerdict>, measure: string) => verdict.budgets.find((b) => b.measure === measure)?.outcome;

describe("the verdict of the speed gate of the loader", () => {
  it("is within for fast loads that import each module one time", () => {
    const verdict = run(25, MODULES);
    expect(verdict.outcome).toBe("within");
    expect(verdict.locked).toBe(true);
  });

  it("is beyond when each block imports again, also when the loads are fast", () => {
    const verdict = run(25, BLOCKS);
    expect(verdict.outcome).toBe("beyond");
    expect(outcome(verdict, IMPORT_MEASURE)).toBe("beyond");
    expect(outcome(verdict, TIME_MEASURE)).toBe("within");
  });

  it("is beyond when the loads take more than the budget", () => {
    const verdict = run(BUDGET_MS * 2, MODULES);
    expect(verdict.outcome).toBe("beyond");
    expect(outcome(verdict, TIME_MEASURE)).toBe("beyond");
  });

  it("does not pass with too few loads", () => {
    expect(run(25, MODULES, 3).outcome).not.toBe("within");
  });
});
