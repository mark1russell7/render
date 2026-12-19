// The accessibility of the runtime: an axe check of three fixture pages, the roles and the keys of a tab list, the
// keyboard path of each event, the polite live region with its rate limit, and no motion under the reduced motion
// setting.

import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** The rules of WCAG 2.2 at the levels A and AA. */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** This function gives each violation of the axe check, as the id of the rule and the selectors of its nodes. */
const violations = async (page: Page): Promise<string[]> => {
  const { violations: found } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  // A node in a shadow root has the selector of each host on its path, then its own selector.
  return found.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.flat().join(" ")}`));
};

/** Each error of the page and each message of its console. The runtime writes nothing on the console. */
let messages: string[] = [];

test.beforeEach(({ page }) => {
  messages = [];
  page.on("console", (m) => messages.push(m.text()));
  page.on("pageerror", (e) => messages.push(e.message));
});

test.afterEach(() => {
  expect(messages).toEqual([]);
});

/** This function opens the page of ten blocks, and waits for the end of the mount of each block. */
const openLayout = async (page: Page, query = ""): Promise<void> => {
  await page.goto(`/layout.html${query}`);
  await page.waitForFunction(() => window.layoutFixture?.readyMs !== undefined);
  expect(await page.evaluate(() => window.layoutFixture.problems)).toEqual([]);
};

/** This function opens the page of the mount contract. */
const openMount = async (page: Page): Promise<void> => {
  await page.goto("/");
  await page.waitForFunction(() => "fixture" in window);
};

test.describe("the axe check", () => {
  // The rules are the same in each browser, and one browser gives one clear result.
  test.skip(({ browserName }) => browserName !== "chromium", "the axe check runs in Chromium");

  test("passes on the page of the mount contract with two blocks", async ({ page }) => {
    await openMount(page);
    for (const [block, level] of [["a", 3], ["b", 5]] as const) expect(await page.evaluate(([b, l]) => window.fixture.mount(b, "gauge", { label: `Load ${b}`, level: l }), [block, level] as const)).toBe(true);
    expect(await violations(page)).toEqual([]);
  });

  test("passes on a page with a block that failed: the missing part and the table view", async ({ page }) => {
    await openMount(page);
    const data = { points: [{ time: "10:00", load: 3 }, { time: "11:00", load: 5 }] };
    expect(await page.evaluate((d) => window.fixture.mount("b", "broken", {}, d), data)).toBe(false);
    await expect(page.locator("[data-page-fallback]").locator("table")).toHaveCount(1);
    expect(await violations(page)).toEqual([]);
  });

  test("passes on the page of ten blocks, in each tab, in the light and the dark theme", async ({ page }) => {
    await openLayout(page);
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      for (const tab of await page.getByRole("tab").all()) {
        await tab.click();
        expect(await violations(page), `${theme}, the tab ${await tab.textContent()}`).toEqual([]);
      }
    }
  });

  test("finds a control with no label", async ({ page }) => {
    await openMount(page);
    expect(await page.evaluate(() => window.fixture.mount("b", "unlabeled"))).toBe(true);
    const found = await violations(page);
    // The page has only the block of the unlabeled component, so axe finds its button. The selector of the host can be short.
    expect(found).toEqual([expect.stringMatching(/^button-name: (?:.+ )?button$/u)]);
  });
});

test.describe("the tabs of a layout", () => {
  test("have the roles of a tab list, with one tab stop and a panel with the name of its tab", async ({ page }) => {
    await openLayout(page);
    const tabs = page.getByRole("tablist", { name: "Service views" }).getByRole("tab");
    await expect(tabs).toHaveText(["Counts", "Stores", "Tables"]);
    expect(await tabs.evaluateAll((all) => all.map((t) => [t.getAttribute("aria-selected"), t.getAttribute("tabindex")]))).toEqual([
      ["true", "0"],
      ["false", "-1"],
      ["false", "-1"],
    ]);
    const panel = page.getByRole("tabpanel", { name: "Counts" });
    await expect(panel).toBeVisible();
    expect(await panel.getAttribute("id")).toBe(await tabs.first().getAttribute("aria-controls"));
    await expect(page.getByRole("tabpanel")).toHaveCount(1);
  });

  test("move with the arrow keys, Home and End, and tell the host each change", async ({ page }) => {
    await openLayout(page);
    await page.getByRole("tab", { name: "Counts" }).focus();
    const selected = () => page.getByRole("tab", { selected: true });
    for (const [key, name] of [["ArrowRight", "Stores"], ["ArrowRight", "Tables"], ["ArrowRight", "Counts"], ["ArrowLeft", "Tables"], ["Home", "Counts"], ["End", "Tables"]] as const) {
      await page.keyboard.press(key);
      await expect(selected()).toHaveText(name);
      await expect(selected()).toBeFocused();
      await expect(page.getByRole("tabpanel", { name })).toBeVisible();
    }
    expect(await page.evaluate(() => window.layoutFixture.tabs)).toEqual([[[1], 1], [[1], 2], [[1], 0], [[1], 2], [[1], 0], [[1], 2]]);
  });
});

test.describe("the keys and the style of a tab list", () => {
  test("leaves an arrow key with Alt, Control or Meta to the browser, and does not change the tab", async ({ page }) => {
    await openLayout(page);
    await page.getByRole("tab", { name: "Counts" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.evaluate(() => {
      // The listener of the window runs after the listener of the tab list, so it sees what the list did.
      addEventListener("keydown", (event) => {
        if (event.key.startsWith("Arrow")) document.body.dataset["prevented"] = `${document.body.dataset["prevented"] ?? ""}${String(event.defaultPrevented)};`;
      });
    });
    for (const key of ["Alt+ArrowLeft", "Control+ArrowRight", "Meta+ArrowLeft"]) await page.keyboard.press(key);
    await expect(page.getByRole("tab", { selected: true })).toHaveText("Stores");
    expect(await page.evaluate(() => document.body.dataset["prevented"])).toBe("false;false;false;");
    expect(await page.evaluate(() => window.layoutFixture.tabs)).toEqual([[[1], 1]]);
  });

  test("moves the other way with the arrow keys on a page from right to left", async ({ page }) => {
    await openLayout(page);
    await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"));
    await page.getByRole("tab", { name: "Counts" }).focus();
    const selected = page.getByRole("tab", { selected: true });
    await page.keyboard.press("ArrowLeft");
    await expect(selected).toHaveText("Stores");
    await page.keyboard.press("ArrowRight");
    await expect(selected).toHaveText("Counts");
  });

  test("adds the style of a layout that comes into a shadow root after its draw", async ({ page }) => {
    await openLayout(page);
    await page.evaluate(() => window.layoutFixture.detached());
    await expect(page.getByRole("tablist", { name: "Later views" })).toHaveCSS("display", "flex");
  });
});

/** The facts of the element that has the focus, also in a shadow root. */
interface Focus {
  readonly tag: string;
  readonly type: string | null;
  readonly role: string | null;
  readonly block: string | null;
  readonly text: string;
}

const focused = (page: Page): Promise<Focus | null> =>
  page.evaluate(() => {
    let el: Element | null = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (el === null || el === document.body) return null;
    const root = el.getRootNode();
    const block = root instanceof ShadowRoot ? root.host.getAttribute("data-page-block") : null;
    return { tag: el.tagName, type: el.getAttribute("type"), role: el.getAttribute("role"), block, text: el.textContent ?? "" };
  });

test.describe("the keyboard path of each event", () => {
  // In WebKit, the Tab key skips the buttons by a setting of the platform. The keys of the tab list run in each browser.
  test.skip(({ browserName }) => browserName === "webkit", "the Tab key of WebKit skips buttons");

  test("each event of each block and each tab starts with the keyboard only", async ({ page }) => {
    await openLayout(page);
    const tabCount = await page.getByRole("tab").count();
    const stops: string[] = [];
    for (let tab = 0; tab < tabCount; tab += 1) {
      // Each walk starts at the heading of the page and goes to the end of the page with the Tab key. The focus on the
      // heading sets the start of the walk in each browser.
      await page.evaluate(() => {
        const heading = document.querySelector("h1");
        if (heading === null) throw new Error("the page has no heading");
        heading.tabIndex = -1;
        heading.focus();
      });
      stops.push(`walk ${String(tab)}`);
      for (let step = 0; step < 80; step += 1) {
        await page.keyboard.press("Tab");
        const at = await focused(page);
        if (at === null) break;
        stops.push(`${at.block ?? "-"} ${at.role ?? at.tag} ${at.text.slice(0, 20)}`);
        if (at.role === "tab") {
          // The selected tab has the one tab stop of the list. The keys go to the tab of this walk.
          await page.keyboard.press("Home");
          for (let i = 0; i < tab; i += 1) await page.keyboard.press("ArrowRight");
        } else if (at.block !== null && at.tag === "BUTTON") await page.keyboard.press("Enter");
        else if (at.block !== null && at.type === "checkbox") await page.keyboard.press("Space");
      }
    }
    const events = await page.evaluate(() => window.layoutFixture.events.map(([block, event]) => `${String(block)} ${String(event)}`));
    expect(new Set(events), stops.join("\n")).toEqual(
      new Set([
        "api pick",
        "web pick",
        ...["requests", "errors", "users", "queue"].flatMap((b) => [`${b} refresh`, `${b} select`]),
        "db pick",
        "cache pick",
      ]),
    );
    // The second walk selects the second tab. The third walk starts on it, goes to the first tab, then to the third.
    expect(await page.evaluate(() => window.layoutFixture.tabs.map(([, index]) => index))).toEqual([1, 0, 1, 2]);
  });
});

test.describe("the live region", () => {
  test("is polite, and says the first words at once and only the newest words of a gap at its end", async ({ page }) => {
    await openLayout(page, "?gap=600");
    const region = page.locator("[data-page-live]");
    expect(await region.evaluate((el) => [el.getAttribute("role"), el.getAttribute("aria-live"), el.getAttribute("aria-atomic")])).toEqual(["status", "polite", "true"]);
    await page.evaluate(() => {
      for (const value of [43, 44, 45, 46]) window.layoutFixture.count("requests", value);
    });
    await expect(region).toHaveText("Requests: 43");
    await expect(region).toHaveText("Requests: 46");
    expect(await page.evaluate(() => window.layoutFixture.live)).toEqual(["Requests: 43", "Requests: 46"]);
  });
});

/** This function gives the count, the count of frames of the count-up, and the transition of the bar of a counter. */
const counter = (page: Page, block: string) =>
  page.locator(`[data-page-block="${block}"]`).evaluate((host) => {
    const root = host.shadowRoot as ShadowRoot;
    const section = root.querySelector("section") as HTMLElement;
    return { count: root.querySelector(".count")?.textContent, frames: Number(section.dataset["frames"]), transition: parseFloat(getComputedStyle(root.querySelector(".bar") as Element).transitionDuration) };
  });

test.describe("the reduced motion setting", () => {
  test("stops the count-up and each transition", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openLayout(page);
    expect(await counter(page, "requests")).toEqual({ count: "42", frames: 0, transition: expect.closeTo(0, 4) as unknown as number });
  });

  test("lets the count-up run with no such setting, and stops it when the reader turns the setting on", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // A count-up of one minute: only the stop of the motion shows the end value within the time of the poll.
    await openLayout(page, "?countup=60000");
    expect((await counter(page, "requests")).transition).toBeCloseTo(0.6, 3);
    await expect.poll(async () => (await counter(page, "requests")).frames).toBeGreaterThan(0);
    await page.evaluate(() => window.layoutFixture.count("requests", 90));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(async () => (await counter(page, "requests")).count).toBe("90");
    expect((await counter(page, "requests")).transition).toBeCloseTo(0, 4);
  });
});
