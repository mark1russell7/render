// The load budgets of the page of ten blocks at the 75th percentile of the loads. The first budget is a time. The second
// budget is a ratio: the page of a document against the page of code with the same blocks. The project `load` runs this
// file after the other browser tests, with one worker, so no other test shares the computer.

import { armOrder } from "@mark1russell7/rigor-bench";
import { quantile } from "@mark1russell7/rigor-statistics";
import { expect, test, type Browser, type TestInfo } from "@playwright/test";
import { LOADS, loadVerdict, ratioVerdict } from "./load-budget.ts";

/**
 * The budget of the 75th percentile, in milliseconds. The budget is the largest 75th percentile of the first CI runs,
 * times 2. Thus the gate holds the order of the time, not the noise of a runner. The environment variable
 * `PAGE_LOAD_P75_BUDGET_MS` changes it for one test.
 */
const BUDGET_MS = Number(process.env["PAGE_LOAD_P75_BUDGET_MS"] ?? "50");

/**
 * The largest 75th percentile of the ratio. A page of a document that is more than 20 % slower than its page of code
 * must not replace it. The environment variable `PAGE_LOAD_RATIO_LIMIT` changes the limit for one test.
 */
const RATIO_LIMIT = Number(process.env["PAGE_LOAD_RATIO_LIMIT"] ?? "1.2");

/** The network of the paired loads: the round trip and the rate of a good mobile connection. */
const NETWORK = { offline: false, latency: 40, downloadThroughput: (10 * 1024 * 1024) / 8, uploadThroughput: (5 * 1024 * 1024) / 8 };

const round = (value: number, digits = 1): number => Number(value.toFixed(digits));

const p75 = (values: readonly number[], digits?: number): number => round(quantile(values, 0.75), digits);

/** This function writes the record of a run: an attachment, and a line in the log of the job. */
const report = async (info: TestInfo, name: string, record: object): Promise<void> => {
  await info.attach(name, { body: JSON.stringify(record), contentType: "application/json" });
  process.stdout.write(`${name} ${JSON.stringify(record)}\n`);
};

/** The count of loads that give the parts of the page of ten blocks. The gate does not use these loads. */
const PART_LOADS = 10;

/** This function gives the middle value of each part of a list of loads. */
const middle = (list: readonly Readonly<Record<string, number>>[]): Record<string, number> =>
  Object.fromEntries(Object.keys(list[0] ?? {}).map((part) => [part, round(quantile(list.map((l) => l[part] ?? Number.NaN), 0.5))]));

/**
 * This function gives the parts of one load of the page of ten blocks, in milliseconds. The browser counts the time of the
 * scripts, the styles and the layout. These counts cost time, so the loads of the gate do not have them.
 */
const partsOfTen = async (browser: Browser): Promise<Record<string, number>> => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send("Performance.enable");
  await page.goto("/layout.html");
  await page.waitForFunction(() => window.layoutFixture?.readyMs !== undefined);
  const { metrics } = await session.send("Performance.getMetrics");
  const count = (name: string): number => metrics.find((metric) => metric.name === name)?.value ?? Number.NaN;
  const marks = await page.evaluate(() => {
    const at = Object.fromEntries(performance.getEntriesByType("mark").map((mark) => [mark.name, mark.startTime]));
    const modules = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((e) => new URL(e.name).pathname.startsWith("/shared/"));
    return {
      htmlMs: (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).responseEnd,
      hostStartMs: at["host-start"] ?? Number.NaN,
      mountsStartedMs: at["mounts-started"] ?? Number.NaN,
      modulesMs: Math.max(...modules.map((e) => e.responseEnd)),
      readyMs: window.layoutFixture.readyMs ?? Number.NaN,
    };
  });
  await context.close();
  return {
    ...marks,
    scriptMs: count("ScriptDuration") * 1000,
    styleMs: count("RecalcStyleDuration") * 1000,
    styles: count("RecalcStyleCount"),
    layoutMs: count("LayoutDuration") * 1000,
    layouts: count("LayoutCount"),
  };
};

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
  await report(info, "page-load", { loads: LOADS, p75Ms: p75(times), budgetMs: BUDGET_MS, outcome: verdict.outcome, timesMs: times.map((t) => round(t)) });
  const parts: Record<string, number>[] = [];
  for (let i = 0; i < PART_LOADS; i += 1) parts.push(await partsOfTen(browser));
  await report(info, "page-load-work", middle(parts));
  expect(verdict.outcome, verdict.reason).toBe("within");
});

/** The parts of one load: where its time goes. The times are in milliseconds from the start of the navigation. */
type LoadParts = {
  readonly readyMs: number;
  /** The end of the last script. */
  readonly scriptsMs: number;
  /** The start of the first read of data, and the end of the last one. */
  readonly readStartMs: number;
  readonly readEndMs: number;
  readonly scriptKb: number;
  readonly requests: number;
};

/** This function gives the parts of one load on the slow network, in a new browser context with an empty cache. */
const loadOf = async (browser: Browser, name: "document" | "code"): Promise<LoadParts> => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", NETWORK);
  await page.goto(`/${name}.html`);
  await page.waitForFunction(() => window.loadFixture?.readyMs !== undefined);
  const { readyMs, errors } = await page.evaluate(() => window.loadFixture);
  // A page with an uncaught error did not do the same work, so its time does not count.
  expect(errors, `the errors of the page ${name}`).toEqual([]);
  await expect(page.locator("table")).toHaveCount(2);
  const parts = await page.evaluate(() => {
    const all = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const scripts = all.filter((e) => new URL(e.name).pathname.endsWith(".js"));
    const reads = all.filter((e) => new URL(e.name).pathname.startsWith("/data/"));
    return {
      scriptsMs: Math.max(...scripts.map((e) => e.responseEnd)),
      readStartMs: Math.min(...reads.map((e) => e.startTime)),
      readEndMs: Math.max(...reads.map((e) => e.responseEnd)),
      scriptKb: scripts.reduce((sum, e) => sum + e.encodedBodySize, 0) / 1000,
      requests: all.length,
    };
  });
  await context.close();
  return { readyMs: readyMs ?? Number.NaN, ...parts };
};

test("the page of a document loads at most 20 % slower than its page of code at the 75th percentile", async ({ browser }, info) => {
  test.setTimeout(300_000);
  const rounds: Record<"document" | "code" | "codeAgain", number>[] = [];
  const loads: Record<"document" | "code", LoadParts[]> = { document: [], code: [] };
  for (let i = 0; i < LOADS; i += 1) {
    const times = { document: 0, code: 0, codeAgain: 0 };
    for (const arm of armOrder(["document", "code", "codeAgain"] as const, i)) {
      const page = arm === "document" ? "document" : "code";
      const load = await loadOf(browser, page);
      loads[page].push(load);
      times[arm] = load.readyMs;
    }
    rounds.push(times);
  }
  const ratios = rounds.map((r) => r.document / r.code);
  const verdict = ratioVerdict(ratios, RATIO_LIMIT);
  await report(info, "page-load-ratio", {
    rounds: LOADS,
    documentP75Ms: p75(rounds.map((r) => r.document)),
    codeP75Ms: p75(rounds.map((r) => r.code)),
    ratioP75: p75(ratios, 3),
    // The page of code against itself: the noise of the run.
    aaRatioP75: p75(rounds.map((r) => r.codeAgain / r.code), 3),
    limit: RATIO_LIMIT,
    outcome: verdict.outcome,
    timesMs: rounds.map((r) => [round(r.document), round(r.code), round(r.codeAgain)]),
  });
  // The middle load of each page, part by part: it shows where the time of a slow page goes.
  await report(info, "page-load-parts", { document: middle(loads.document), code: middle(loads.code) });
  expect(verdict.outcome, verdict.reason).toBe("within");
});

/** This function gives `LOADS` values at a limit, with `over` of them above it. */
const valuesWith = (over: number, limit: number): number[] => Array.from({ length: LOADS }, (_, i) => (i < over ? limit * 1.02 : limit));

// The gates of the gates, with values as data: they need no browser.
test("a load gate is not within for values over its limit, and for values that do not decide it", () => {
  for (const [verdict, limit] of [[loadVerdict, 50], [ratioVerdict, 1.2]] as const) {
    expect(verdict(valuesWith(0, limit), limit).outcome).toBe("within");
    expect(verdict(valuesWith(4, limit), limit).outcome).toBe("within");
    expect(verdict(valuesWith(5, limit), limit).outcome).toBe("cannot decide");
    expect(verdict(valuesWith(LOADS, limit), limit).outcome).toBe("beyond");
  }
});
