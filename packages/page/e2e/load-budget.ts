// The load budget of the page of ten blocks, as data of `@mark1russell7/rigor-bench`: a locked rung with a budget at the
// 75th percentile. The rung is `within` only when the high end of the 95 % interval of that percentile is at most the
// budget. Thus a run that the loads cannot decide does not pass.

import { rungVerdict, type Rung, type RungVerdict } from "@mark1russell7/rigor-bench";

/**
 * The count of loads of one run. The high end of the interval of 40 loads is the 36th time from the smallest one. Thus 4
 * slow loads do not stop the gate.
 */
export const LOADS = 40;

const MEASURE = "page load";

/** This function gives the verdict of the load times of one run against the budget, in milliseconds. */
export function loadVerdict(timesMs: readonly number[], budgetMs: number): RungVerdict {
  const rung: Rung = {
    name: "page of ten blocks",
    at: { blocks: 10 },
    test: "load.spec.ts",
    locked: true,
    budgets: [{ kind: "quantile", measure: MEASURE, unit: "ms", quantile: 0.75, limit: budgetMs }],
  };
  const at = new Date().toISOString();
  return rungVerdict(
    rung,
    {
      rung: rung.name,
      commit: process.env["GITHUB_SHA"] ?? "local",
      at,
      real: ["the loads of the production build, each in a new browser context"],
      synthetic: ["the fixture page of ten blocks"],
      evidence: [{ kind: "quantile", measure: MEASURE, values: timesMs }],
    },
    { now: at },
  );
}
