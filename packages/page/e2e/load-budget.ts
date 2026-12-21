// The budgets of the load tests, as data of `@mark1russell7/rigor-bench`: a locked rung with a budget at the 75th
// percentile. The rung is `within` only when the high end of the 95 % interval of that percentile is at most the
// budget. Thus a run that the loads cannot decide does not pass.

import { rungVerdict, type Rung, type RungVerdict } from "@mark1russell7/rigor-bench";

/**
 * The count of loads of one run. The high end of the interval of 40 loads is the 36th time from the smallest one. Thus 4
 * slow loads do not stop the gate.
 */
export const LOADS = 40;

/** One gate: what it measures, and the largest 75th percentile that it permits. */
interface LoadGate {
  readonly name: string;
  readonly measure: string;
  readonly unit: string;
  readonly limit: number;
  readonly real: string;
}

/** This function gives the verdict of the values of one run against the 75th percentile of a gate. */
function verdictOf({ name, measure, unit, limit, real }: LoadGate, values: readonly number[]): RungVerdict {
  const rung: Rung = {
    name,
    at: { blocks: 10 },
    test: "load.spec.ts",
    locked: true,
    budgets: [{ kind: "quantile", measure, unit, quantile: 0.75, limit }],
  };
  const at = new Date().toISOString();
  return rungVerdict(
    rung,
    {
      rung: name,
      commit: process.env["GITHUB_SHA"] ?? "local",
      at,
      real: [real],
      synthetic: ["the fixture page of ten blocks"],
      evidence: [{ kind: "quantile", measure, values }],
    },
    { now: at },
  );
}

/** This function gives the verdict of the load times of one run against the budget, in milliseconds. */
export const loadVerdict = (timesMs: readonly number[], budgetMs: number): RungVerdict =>
  verdictOf({ name: "page of ten blocks", measure: "page load", unit: "ms", limit: budgetMs, real: "the loads of the production build, each in a new browser context" }, timesMs);

/**
 * This function gives the verdict of the ratios of one run: the load time of the page of a document over the load time of
 * the page of code in the same round.
 */
export const ratioVerdict = (ratios: readonly number[], limit: number): RungVerdict =>
  verdictOf({ name: "page of a document against its page of code", measure: "load ratio", unit: "times", limit, real: "pairs of loads of the production build on a slow network, in a turned order" }, ratios);
