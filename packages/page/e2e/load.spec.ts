// The load budget of the page of ten blocks: the time from the start of the navigation to the end of the mount of each
// block, at the 75th percentile of the loads. The project `load` runs this file after the other browser tests, so no
// other test shares the computer.

import { quantile } from "@mark1russell7/rigor-statistics";
import { expect, test } from "@playwright/test";
import { LOADS, loadVerdict } from "./load-budget.ts";

/**
 * The budget of the 75th percentile, in milliseconds. The budget is the largest 75th percentile of the first CI runs,
 * times 2. Thus the gate holds the order of the time, not the noise of a runner. The environment variable
 * `PAGE_LOAD_P75_BUDGET_MS` changes it for one test.
 */
const BUDGET_MS = Number(process.env["PAGE_LOAD_P75_BUDGET_MS"] ?? "50");

test("the page of ten blocks loads within its budget at the 75th percentile", async ({ browser }, info) => {
  const times: number[] = [];
  for (let i = 0; i < LOADS; i += 1) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/layout.html");
    await page.waitForFunction(() => window.layoutFixture?.readyMs !== undefined);
    times.push(await page.evaluate(() => window.layoutFixture.readyMs ?? Number.NaN));
    expect(await page.evaluate(() => window.layoutFixture.problems)).toEqual([]);
    await context.close();
  }
  const verdict = loadVerdict(times, BUDGET_MS);
  const record = {
    loads: LOADS,
    p75Ms: Math.round(quantile(times, 0.75) * 10) / 10,
    budgetMs: BUDGET_MS,
    outcome: verdict.outcome,
    timesMs: times.map((t) => Math.round(t * 10) / 10),
  };
  await info.attach("page-load", { body: JSON.stringify(record), contentType: "application/json" });
  // The line in the log of the job is the record of each run of CI.
  process.stdout.write(`page-load ${JSON.stringify(record)}\n`);
  expect(verdict.outcome, verdict.reason).toBe("within");
});

/** This function gives `LOADS` times of 50 ms, with `over` of them at 51 ms. */
const timesWith = (over: number): number[] => Array.from({ length: LOADS }, (_, i) => (i < over ? 51 : 50));

// The gate of the gate, with times as data: it needs no browser.
test("the load budget is not within for times over it, and for times that do not decide it", () => {
  expect(loadVerdict(timesWith(0), 50).outcome).toBe("within");
  expect(loadVerdict(timesWith(4), 50).outcome).toBe("within");
  expect(loadVerdict(timesWith(5), 50).outcome).toBe("cannot decide");
  expect(loadVerdict(timesWith(LOADS), 50).outcome).toBe("beyond");
});
