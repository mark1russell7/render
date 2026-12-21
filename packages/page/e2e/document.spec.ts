// The mount of a page document in a browser: the blocks with their data, the actions, the theme, the blocks that fail
// and the end of the page. The page writes nothing on the console.

import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

let messages: string[] = [];

test.beforeEach(({ page }) => {
  messages = [];
  page.on("console", (m) => messages.push(m.text()));
  page.on("pageerror", (e) => messages.push(e.message));
});

test.afterEach(() => {
  expect(messages).toEqual([]);
});

const open = async (page: Page, query = ""): Promise<void> => {
  await page.goto(`/document.html${query}`);
  await page.waitForFunction(() => window.loadFixture?.readyMs !== undefined);
};

const slot = (page: Page, key: string) => page.locator(`[data-page-slot="${key}"]`);

test("draws the blocks of the document in their order, with their titles, notes and rows", async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => window.documentFixture.page.ready)).toBe(true);
  expect(await page.locator("[data-page-slot]").evaluateAll((slots) => slots.map((s) => s.getAttribute("data-page-slot")))).toEqual(["api", "web", "services", "hosts", "requests", "errors", "users", "queue", "db", "cache"]);
  const services = page.getByRole("group", { name: "Services" });
  await expect(services.getByRole("heading", { level: 2, name: "Services" })).toBeVisible();
  await expect(services.locator("tbody tr")).toHaveCount(3);
  await expect(services).toContainText("Pick a level to keep the services");
  expect(await page.evaluate(() => window.documentFixture.problems)).toEqual([]);
});

test("loads each module one time, from the preload links in the head of the page", async ({ page }) => {
  const modules: string[] = [];
  page.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    if (pathname.startsWith("/shared/")) modules.push(pathname + search);
  });
  await open(page);
  expect(modules).toHaveLength(3);
  expect(new Set(modules)).toEqual(new Set(["/shared/counter.js?v=1.0.0", "/shared/gauge.js?v=1.0.0", "/shared/table.js?v=1.0.0"]));
  expect(await page.locator('link[rel="modulepreload"][href*="?v="]').count()).toBe(3);
});

test("reads its data before the runtime is there, and each read goes out one time", async ({ page }) => {
  const reads: string[] = [];
  const both = new Promise<void>((done) => {
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith("/data/") && reads.push(pathname) === 2) done();
    });
  });
  // The runtime waits for the reads. A page whose reads wait for the runtime never gets ready.
  await page.route(/\/assets\/runtime-[^/]+\.js$/u, async (route) => {
    await both;
    await route.continue();
  });
  await open(page);
  await expect(slot(page, "services").locator("tbody tr")).toHaveCount(3);
  await expect(slot(page, "hosts").locator("tbody tr")).toHaveCount(2);
  expect(reads).toHaveLength(2);
  expect(new Set(reads)).toEqual(new Set(["/data/hosts.json", "/data/services.json"]));
});

test("starts an action with the keyboard, and only the block that depends on it changes", async ({ page }) => {
  await open(page);
  await slot(page, "web").getByRole("textbox").fill("kept");
  await slot(page, "api").getByRole("button", { name: "Pick" }).focus();
  await page.keyboard.press("Enter");
  // The first gauge has the level 3, so the service with the load 2 goes.
  await expect(slot(page, "services").locator("tbody tr")).toHaveCount(2);
  await expect(slot(page, "hosts").locator("tbody tr")).toHaveCount(2);
  await expect(slot(page, "web").getByRole("textbox")).toHaveValue("kept");
  expect(await page.evaluate(() => [window.documentFixture.links, window.documentFixture.page.state.values()])).toEqual([[{ least: 3 }], { least: 3 }]);
});

test("follows the theme of the page and of the system with no new mount", async ({ page }) => {
  await open(page);
  const text = slot(page, "web").getByRole("textbox");
  await text.fill("kept");
  const ink = () => slot(page, "web").locator("output").evaluate((output) => getComputedStyle(output).color);
  expect(await ink()).toBe("rgb(17, 34, 51)");
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await expect.poll(ink).toBe("rgb(221, 238, 255)");
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
  await expect.poll(ink).toBe("rgb(17, 34, 51)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(ink).toBe("rgb(221, 238, 255)");
  await expect(text).toHaveValue("kept");
});

test("shows the data and the reason for each block that fails, with one error record for each failure", async ({ page }) => {
  await open(page, "?page=faults");
  await expect(slot(page, "good").locator("output")).toHaveText("3");
  await expect(slot(page, "gone").getByText(/^This part is missing: the view fixture\.absent/u)).toBeVisible();
  await expect(slot(page, "gone").getByRole("cell", { name: "north" })).toBeVisible();
  await expect(slot(page, "broken").getByText(/^The part fixture\.broken is missing/u)).toBeVisible();
  await expect(slot(page, "broken").getByRole("cell", { name: "south" })).toBeVisible();
  await expect(slot(page, "refused").getByText(/the host has no procedure users\.delete/u)).toBeVisible();
  const problems = await page.evaluate(() => window.documentFixture.problems.map((p) => `${p.kind}: ${p.record.format}`));
  expect(problems).toHaveLength(3);
  expect(new Set(problems)).toEqual(new Set(["binding: otel-ts.error/1", "mount: otel-ts.error/1", "view: otel-ts.error/1"]));
});

test("leaves only the nodes of the host after an unmount", async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.documentFixture.page.unmount());
  expect(await page.locator("main").evaluate((main) => Array.from(main.children, (child) => child.tagName))).toEqual(["H1"]);
});

test("passes the axe check, with and without blocks that fail, in the light and the dark theme", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the axe check runs in Chromium");
  for (const query of ["", "?page=faults"]) {
    await open(page, query);
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.flat().join(" ")}`)), `${query}, ${theme}`).toEqual([]);
    }
  }
});
