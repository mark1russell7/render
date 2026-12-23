import { expect, test, type Page } from "@playwright/test";
import type { Counts } from "./counts.ts";

const INK = { light: "rgb(17, 34, 51)", dark: "rgb(221, 238, 255)" };

/** Each message of the console and each error of the page. The runtime writes nothing on the console. */
let messages: string[] = [];

test.beforeEach(async ({ page }) => {
  messages = [];
  page.on("console", (m) => messages.push(m.text()));
  page.on("pageerror", (e) => messages.push(e.message));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.waitForFunction(() => "fixture" in window);
});

test.afterEach(() => {
  expect(messages).toEqual([]);
});

/** This function counts the nodes of the document, with the nodes of each shadow root. */
const nodes = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const count = (root: Node): number => {
      let sum = 1;
      for (const child of root.childNodes) sum += count(child);
      return root instanceof Element && root.shadowRoot !== null ? sum + count(root.shadowRoot) : sum;
    };
    return count(document);
  });

const counts = (page: Page): Promise<Counts | undefined> => page.evaluate(() => window.counts);

const mountGauge = async (page: Page, block = "b", level = 3): Promise<void> => {
  expect(await page.evaluate(([b, l]) => window.fixture.mount(b, "gauge", { label: "Load", level: l }), [block, level] as const)).toBe(true);
};

const color = (page: Page, selector: string): Promise<string> => page.locator(selector).evaluate((el) => getComputedStyle(el).color);

test("a component mounts in its shadow root, with the tokens of the page and its own style", async ({ page }) => {
  await mountGauge(page);
  await expect(page.locator("output")).toHaveText("3");
  expect(await page.evaluate(() => document.querySelector('[data-page-block="b"]')?.shadowRoot?.querySelector("output")?.textContent)).toBe("3");
  // The rule of the page for an output does not reach the component, and the rule of the component stays in its root.
  expect(await color(page, "output")).toBe(INK.light);
  const line = (selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).textDecorationLine);
  expect([await line("[data-page-block] p"), await line("#outside")]).toEqual(["underline", "none"]);
  expect(await page.evaluate(() => window.fixture.problems)).toEqual([]);
});

test("a theme change is one update, with no new mount", async ({ page }) => {
  await mountGauge(page);
  await page.getByLabel("note").fill("keep this text");
  const before = await page.locator("output").elementHandle();
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await expect.poll(() => color(page, "output")).toBe(INK.dark);
  expect(await counts(page)).toEqual({ mounts: 1, updates: ["dark"], unmounts: 0 });
  // The same nodes stay, so the component keeps its state.
  expect(await page.evaluate((el) => el?.isConnected, before)).toBe(true);
  await expect(page.getByLabel("note")).toHaveValue("keep this text");
});

test("a chart of a catalog draws in its root, sends its event and starts again for a new scheme", async ({ page }) => {
  const rows = { items: [{ name: "Build", value: 12 }, { name: "Test", value: 30 }] };
  expect(await page.evaluate((data) => window.fixture.mount("b", "bars", { label: "Jobs" }, data), rows)).toBe(true);
  const figure = page.getByRole("figure", { name: "Jobs" });
  await expect(figure.getByRole("button")).toHaveText(["Build 12", "Test 30"]);
  await expect(figure).toHaveAttribute("data-theme", "light");
  expect(await color(page, "figure button >> nth=0")).toBe(INK.light);
  await page.evaluate((data) => window.fixture.update("b", "bars", { label: "Jobs", limit: 1 }, data), rows);
  await expect(figure.getByRole("button")).toHaveText(["Build 12"]);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await expect(figure).toHaveAttribute("data-theme", "dark");
  await expect(figure.getByRole("button")).toHaveText(["Build 12"]);
  expect(await color(page, "figure button")).toBe(INK.dark);
  await figure.getByRole("button").click();
  expect(await page.evaluate(() => [window.fixture.events, window.fixture.problems])).toEqual([[["b", "pick", { names: ["Build"] }]], []]);
});

test("a change of the system setting is one update for each block", async ({ page }) => {
  await mountGauge(page, "a");
  await mountGauge(page, "b");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => counts(page)).toEqual({ mounts: 2, updates: ["dark", "dark"], unmounts: 0 });
  expect(await page.locator("output").evaluateAll((all) => all.map((el) => getComputedStyle(el).color))).toEqual([INK.dark, INK.dark]);
});

test("a page with no single color scheme has the scheme of its tokens, in each form of a CSS color", async ({ page }) => {
  await mountGauge(page);
  const steps: [colorScheme: string, bg: string, ink: string, scheme: string][] = [
    ["normal", "#101418", "white", "dark"],
    ["light dark", "hsl(0 0% 96%)", "oklch(0.2 0.02 250)", "light"],
    ["normal", "rgb(10 20 30)", "lab(90 0 0)", "dark"],
    ["light dark", "light-dark(#ffffff, #101418)", "light-dark(#101418, #ffffff)", "light"],
  ];
  const updates: string[] = [];
  for (const [colorScheme, bg, ink, scheme] of steps) {
    await page.evaluate(
      ([scheme_, bg_, ink_]) => {
        const root = document.documentElement;
        root.style.setProperty("color-scheme", scheme_);
        root.style.setProperty("--bg", bg_);
        root.style.setProperty("--ink", ink_);
        root.setAttribute("data-theme", "light");
      },
      [colorScheme, bg, ink] as const,
    );
    updates.push(scheme);
    await expect.poll(async () => (await counts(page))?.updates).toEqual(updates);
  }
  // The page follows the system here through its own colors.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(async () => (await counts(page))?.updates).toEqual([...updates, "dark"]);
  expect(await page.locator("html > i").count()).toBe(0);
});

test("a component that mounts on a dark page draws dark with no update", async ({ page }) => {
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await mountGauge(page);
  expect(await color(page, "output")).toBe(INK.dark);
  expect(await counts(page)).toEqual({ mounts: 1, updates: [], unmounts: 0 });
});

test("a host that waits for the page reads the theme of a late token file", async ({ page }) => {
  await page.route("**/*.css", async (route) => {
    await new Promise((done) => setTimeout(done, 500));
    await route.continue();
  });
  await page.reload();
  await page.waitForFunction(() => "fixture" in window);
  await mountGauge(page);
  expect(await color(page, "output")).toBe(INK.light);
  expect(await counts(page)).toEqual({ mounts: 1, updates: [], unmounts: 0 });
});

test("an unmount leaves no node", async ({ page }) => {
  const before = await nodes(page);
  await mountGauge(page);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await expect.poll(() => color(page, "output")).toBe(INK.dark);
  expect(await nodes(page)).toBeGreaterThan(before);
  await page.evaluate(() => window.fixture.unmount("b"));
  expect(await nodes(page)).toBe(before);
  expect(await counts(page)).toEqual({ mounts: 1, updates: ["dark"], unmounts: 1 });
});

test("the count of nodes sees a component that leaves a node", async ({ page }) => {
  const before = await nodes(page);
  expect(await page.evaluate(() => window.fixture.mount("b", "leaky"))).toBe(true);
  await page.evaluate(() => window.fixture.unmount("b"));
  expect(await nodes(page)).toBe(before + 1);
});

test("a new plan updates the block, and an event of a component goes to the page", async ({ page }) => {
  await mountGauge(page);
  await page.evaluate(() => window.fixture.update("b", "gauge", { label: "Load", level: 7 }));
  await expect(page.locator("output")).toHaveText("7");
  await page.getByRole("button", { name: "Pick" }).click();
  expect(await page.evaluate(() => window.fixture.events)).toEqual([["b", "pick", { level: 7 }]]);
  expect(await counts(page)).toEqual({ mounts: 1, updates: ["light"], unmounts: 0 });
});
