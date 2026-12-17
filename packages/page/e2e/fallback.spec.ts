import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    /** Each call of the console by a script of the page. */
    written?: string[];
  }
}

const DATA = { points: [{ time: "10:00", load: 3 }, { time: "11:00", load: 5 }] };

/** Each error that no script of the page caught. */
let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // A browser writes a line of its own for each answer 404, and no page can stop that line. Thus the test counts the
  // calls of the console by the scripts of the page.
  await page.addInitScript(() => {
    const written: string[] = (window.written = []);
    for (const [name, write] of Object.entries(console)) {
      if (typeof write !== "function") continue;
      Object.assign(console, {
        [name]: (...args: unknown[]) => {
          written.push(`${name}: ${args.map(String).join(" ")}`);
        },
      });
    }
  });
  await page.goto("/");
  await page.waitForFunction(() => "fixture" in window);
});

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.written)).toEqual([]);
  expect(errors).toEqual([]);
});

/** This function mounts three blocks: a good one, the component of the test with data, and a good one. */
const mountThree = (page: Page, component: "absent" | "broken" | "faulty"): Promise<boolean[]> =>
  page.evaluate(
    ([name, data]) => {
      const { fixture } = window;
      return Promise.all([fixture.mount("a", "gauge", { label: "A", level: 1 }), fixture.mount("b", name, {}, data), fixture.mount("c", "gauge", { label: "C", level: 3 })]);
    },
    [component, DATA] as const,
  );

/** This function checks that the block `b` shows the words and the table of its data, and that the other blocks draw. */
const expectFallback = async (page: Page, words: string): Promise<void> => {
  const block = page.locator('[data-page-block="b"]');
  const note = block.locator('[part="missing"]');
  await expect(note).toBeVisible();
  await expect(note).toContainText(words);
  await expect(block.getByRole("table", { name: "points" })).toBeVisible();
  await expect(block.getByRole("row")).toHaveText([/time\s*load/u, /10:00\s*3/u, /11:00\s*5/u]);
  // No part of the component that failed stays.
  await expect(block.locator("strong")).toHaveCount(0);
  await expect(page.locator("output")).toHaveText(["1", "3"]);
};

/** This function gives the problems of the page, and it checks that each one has an error record of its own. */
const problemsOf = async (page: Page): Promise<string[]> => {
  const { problems, ids } = await page.evaluate(() => ({ problems: window.fixture.problems, ids: window.fixture.records.map((r) => r.id) }));
  expect(new Set(ids).size).toBe(problems.length);
  return problems;
};

test("a module that returns 404 gives the table of the data and one error record", async ({ page }) => {
  const answer = page.waitForResponse(/\/shared\/absent\.js/u);
  expect(await mountThree(page, "absent")).toEqual([true, false, true]);
  expect((await answer).status()).toBe(404);
  await expectFallback(page, "The part fixture.absent is missing: the module /shared/absent.js, version 1.0.0, did not load");
  expect(await problemsOf(page)).toEqual(["import: the module /shared/absent.js, version 1.0.0, did not load"]);
});

test("a mount that throws gives the table of the data and one error record", async ({ page }) => {
  expect(await mountThree(page, "broken")).toEqual([true, false, true]);
  await expectFallback(page, "The part fixture.broken is missing: the mount of the block b failed (the component has a defect).");
  expect(await problemsOf(page)).toEqual(["mount: the mount of the block b failed"]);
});

test("an update that throws gives the table of the data, and the next plan draws the component again", async ({ page }) => {
  expect(await mountThree(page, "faulty")).toEqual([true, true, true]);
  await page.evaluate((data) => window.fixture.update("b", "faulty", { bad: true }, data), DATA);
  await expectFallback(page, "The part fixture.faulty is missing: the update of the block b failed (the component has a defect).");
  expect(await problemsOf(page)).toEqual(["update: the update of the block b failed"]);
  await page.evaluate((data) => {
    window.fixture.update("b", "faulty", {}, data);
    window.fixture.update("b", "faulty", { again: true }, data);
  }, DATA);
  const block = page.locator('[data-page-block="b"]');
  await expect(block.locator("strong")).toHaveText("a good drawing");
  await expect(block.locator('[part="missing"]')).toHaveCount(0);
  await expect(block.getByRole("table")).toHaveCount(0);
});

test("the fallback follows a theme change, and an unmount removes it", async ({ page }) => {
  await mountThree(page, "absent");
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  const block = page.locator('[data-page-block="b"]');
  for (const part of [block.locator('[part="missing"]'), block.getByRole("table")]) {
    await expect.poll(() => part.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(221, 238, 255)");
  }
  await page.evaluate(() => window.fixture.unmount("b"));
  await expect(block).toHaveCount(0);
  await expect(page.locator("output")).toHaveText(["1", "3"]);
});

test("a block with no data shows the reason", async ({ page }) => {
  expect(await page.evaluate(() => window.fixture.mount("b", "absent"))).toBe(false);
  await expect(page.locator('[data-page-block="b"] [part="missing"]')).toBeVisible();
  expect(await problemsOf(page)).toHaveLength(1);
});
