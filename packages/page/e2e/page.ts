// The host of the fixture page: one mounter, the theme from the token file, and one update for each theme change.

import type { DrawPlan } from "../src/index.ts";
import { blockMounter, moduleLoader, mountPlan, readTheme, type BlockHandle, type BlockProblem, type Theme } from "../src/runtime/index.ts";
import { CHARTS_CSS } from "../test/charts.ts";

/** The components of the page, with the export of each module. The host serves no module `absent`. */
const COMPONENTS = {
  gauge: ["gauge", "mountGauge"],
  leaky: ["leaky", "mountLeaky"],
  faulty: ["faulty", "mountFaulty"],
  broken: ["faulty", "mountBroken"],
  absent: ["absent", "mountAbsent"],
  unlabeled: ["unlabeled", "mountUnlabeled"],
  bars: ["charts", "mountBars"],
} as const;

type Component = keyof typeof COMPONENTS;

/** The parts of the page that a test uses. */
export interface FixturePage {
  mount(block: string, component: Component, props?: unknown, data?: unknown): Promise<boolean>;
  update(block: string, component: Component, props: unknown, data?: unknown): void;
  unmount(block: string): void;
  readonly events: unknown[];
  readonly problems: string[];
  /** The error record of each problem. */
  readonly records: BlockProblem["record"][];
}

declare global {
  interface Window {
    fixture: FixturePage;
  }
}

// A module script can start before the style sheet of the page loads, and then the page has no token yet.
if (document.readyState !== "complete") await new Promise((done) => addEventListener("load", done, { once: true }));

const theme = (): Theme => {
  const read = readTheme(document.documentElement);
  if (read.tag === "err") throw new Error(`the token file has no ${read.error.join(", ")}`);
  return read.value;
};

const events: unknown[] = [];
const problems: string[] = [];
const records: BlockProblem["record"][] = [];
const mounter = blockMounter({
  loader: moduleLoader(),
  theme: theme(),
  onEvent: (...event) => void events.push(event),
  onProblem: ({ kind, words, record }) => {
    problems.push(`${kind}: ${words}`);
    records.push(record);
  },
  // The bar chart has the contract of a catalog component.
  adapt: (mount, { view }) => (view === "fixture.bars" ? mountPlan(mount, { css: CHARTS_CSS }) : mount),
  table: { view: "fixture.table", module: { href: "/shared/table.js", export: "mountTable" }, version: "1.0.0" },
});

// The two causes of a theme change: the choice of the reader, and the setting of the system.
const change = (): void => mounter.setTheme(theme());
new MutationObserver(change).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", change);

const plan = (block: string, component: Component, props: unknown, data: unknown): DrawPlan => ({
  kind: "draw",
  block,
  slot: [],
  view: `fixture.${component}`,
  major: 1,
  module: { href: `/shared/${COMPONENTS[component][0]}.js`, export: COMPONENTS[component][1] },
  version: "1.0.0",
  props,
  ...(data === undefined ? {} : { data }),
});

const handles = new Map<string, BlockHandle>();

window.fixture = {
  mount(block, component, props = {}, data?) {
    const handle = mounter.mount(document.querySelector("main") as HTMLElement, plan(block, component, props, data));
    handles.set(block, handle);
    return handle.ready;
  },
  update: (block, component, props, data) => handles.get(block)?.update(plan(block, component, props, data)),
  unmount: (block) => handles.get(block)?.unmount(),
  events,
  problems,
  records,
};
