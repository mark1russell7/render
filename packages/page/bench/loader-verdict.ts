// The budget of the module loader, as a locked rung of `@mark1russell7/rigor-bench`. The page has 200 blocks over 20
// modules. The rung is `within` only when the 75th percentile of the time is under the budget and no load imports more
// than 20 modules.

import { rungVerdict, type Rung, type RungVerdict } from "@mark1russell7/rigor-bench";
import { BLOCKS, MODULES } from "./loader-page.ts";

/** The count of loads of one gate run: one load in each fresh process. */
export const RUNS = 40;

/**
 * The budget of the 75th percentile of the time from the plans to the last mount function, in milliseconds. A load
 * that keeps each import takes approximately 25 ms. A load that imports again for each block takes 200 ms or more.
 */
export const BUDGET_MS = 100;

/** The name of the time measure. */
export const TIME_MEASURE = "plan to last mount";

/** The name of the import measure. */
export const IMPORT_MEASURE = "imports";

/** The rung of the page of 200 blocks over 20 modules. */
export const LOADER_RUNG: Rung = {
  name: `page of ${BLOCKS} blocks over ${MODULES} modules`,
  at: { blocks: BLOCKS, modules: MODULES },
  test: "bench/loader-gate.ts",
  locked: true,
  budgets: [
    { kind: "quantile", measure: TIME_MEASURE, unit: "ms", quantile: 0.75, limit: BUDGET_MS },
    { kind: "worst", measure: IMPORT_MEASURE, unit: "imports", limit: MODULES, minDrills: RUNS },
  ],
};

/** The values of one gate run: the time and the count of imports of each load. */
export interface LoaderRun {
  readonly times: readonly number[];
  readonly imports: readonly number[];
  /** The commit of the run. */
  readonly commit: string;
  /** The time of the verdict, as an ISO 8601 string. */
  readonly at: string;
}

/** This function gives the verdict of one gate run against the rung. */
export function loaderVerdict(run: LoaderRun): RungVerdict {
  return rungVerdict(
    LOADER_RUNG,
    {
      rung: LOADER_RUNG.name,
      commit: run.commit,
      at: run.at,
      real: ["the loader and the mounter of the page runtime", "one load in each fresh Node.js process"],
      synthetic: ["the false DOM of the unit tests", "an import that holds the thread for 1 ms in place of a network load and an evaluation", "no telemetry SDK"],
      evidence: [
        { kind: "quantile", measure: TIME_MEASURE, values: run.times },
        { kind: "worst", measure: IMPORT_MEASURE, values: run.imports },
      ],
    },
    { now: run.at },
  );
}
