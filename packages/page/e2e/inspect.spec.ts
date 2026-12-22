// The action Telemetry of the ring of a block, in a browser. The panel has the context and the records of that block
// only. The page writes nothing on the console.

import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

let messages: string[] = [];

test.beforeEach(async ({ page }) => {
  messages = [];
  page.on("console", (m) => messages.push(m.text()));
  page.on("pageerror", (e) => messages.push(e.message));
  await page.goto("/inspect.html");
  await page.waitForFunction(() => window.inspectFixture !== undefined);
});

test.afterEach(() => {
  expect(messages).toEqual([]);
});

const slot = (page: Page, key: string) => page.locator(`[data-page-slot="${key}"]`);
const inspect = async (page: Page, key: string): Promise<void> => {
  await slot(page, key).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Telemetry" }).click();
};

test("shows the context and the records of the block of the ring only", async ({ page }) => {
  await inspect(page, "jobs");
  const jobs = page.getByRole("dialog", { name: "Telemetry of Jobs of a day" });
  await expect(jobs.locator('[data-key="page.node.id"]')).toContainText("page/jobs");
  await expect(jobs.locator('[data-key="page.block.view"]')).toContainText("chart.bars");
  await expect(jobs.locator('[data-part="spans"]')).toContainText("page.block.mount");
  await expect(jobs.locator('[data-part="spans"]')).toContainText("fixture.bars.render");
  await expect(jobs.locator('[data-part="logs"]')).toContainText("The chart does not draw each name.");
  await expect(jobs.getByRole("cell", { name: "page.block.mount.duration" })).toBeVisible();

  // The panel is over the block at the right of the page.
  await page.keyboard.press("Escape");
  await inspect(page, "tags");
  const tags = page.getByRole("dialog", { name: "Telemetry of tags" });
  await expect(tags.locator('[data-key="page.node.id"]')).toContainText("page/tags");
  await expect(tags.locator('[data-part="spans"]')).toContainText("page.block.mount");
  await expect(tags.locator('[data-part="spans"]')).not.toContainText("fixture.bars.render");
  await expect(tags.locator('[data-part="logs"]')).toContainText("No log record");
  await expect(page.locator("[data-page-inspector]")).toHaveCount(1);
});

test("shows a new record of the block while the panel is open", async ({ page }) => {
  await inspect(page, "jobs");
  const panel = page.getByRole("dialog", { name: "Telemetry of Jobs of a day" });
  await expect(panel.locator('[data-part="spans"]')).not.toContainText("page.action.run");
  await slot(page, "jobs").getByRole("button", { name: "Build 12" }).click();
  await expect(panel.locator('[data-part="spans"]')).toContainText("page.action.run");
});

test("gives the focus back to the element that had it, after the key Escape and after the close button", async ({ page }) => {
  const bar = slot(page, "jobs").getByRole("button", { name: "Build 12" });
  await bar.focus();
  for (const close of ["key", "button"]) {
    expect(await page.evaluate(() => window.inspectFixture?.ring.inspect("jobs"))).toBe(true);
    const panel = page.locator("[data-page-inspector]");
    await expect(panel).toBeFocused();
    if (close === "key") await page.keyboard.press("Escape");
    else await panel.getByRole("button", { name: "Close the inspector" }).click();
    await expect(panel).toHaveCount(0);
    await expect(bar).toBeFocused();
  }
});

test("passes the axe check with the panel open, in the light and the dark theme", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the axe check runs in Chromium");
  await inspect(page, "jobs");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    const { violations } = await new AxeBuilder({ page }).include("[data-page-inspector]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.flat().join(" ")}`)), theme).toEqual([]);
  }
});
