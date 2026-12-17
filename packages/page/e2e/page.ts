// The host of the fixture page: one mounter, the theme from the token file, and one update for each theme change.

import type { DrawPlan } from "../src/index.ts";
import { blockMounter, moduleLoader, readTheme, type BlockHandle, type Theme } from "../src/runtime/index.ts";

/** The parts of the page that a test uses. */
export interface FixturePage {
  mount(block: string, component: "gauge" | "leaky", props?: unknown): Promise<boolean>;
  update(block: string, component: "gauge" | "leaky", props: unknown): void;
  unmount(block: string): void;
  readonly events: unknown[];
  readonly problems: string[];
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
const mounter = blockMounter({
  loader: moduleLoader(),
  theme: theme(),
  onEvent: (...event) => void events.push(event),
  onProblem: ({ kind, words }) => void problems.push(`${kind}: ${words}`),
});

// The two causes of a theme change: the choice of the reader, and the setting of the system.
const change = (): void => mounter.setTheme(theme());
new MutationObserver(change).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", change);

const plan = (block: string, component: "gauge" | "leaky", props: unknown): DrawPlan => ({
  kind: "draw",
  block,
  slot: [],
  view: `fixture.${component}`,
  major: 1,
  module: { href: `/shared/${component}.js`, export: component === "gauge" ? "mountGauge" : "mountLeaky" },
  version: "1.0.0",
  props,
});

const handles = new Map<string, BlockHandle>();

window.fixture = {
  mount(block, component, props = {}) {
    const handle = mounter.mount(document.querySelector("main") as HTMLElement, plan(block, component, props));
    handles.set(block, handle);
    return handle.ready;
  },
  update: (block, component, props) => handles.get(block)?.update(plan(block, component, props)),
  unmount: (block) => handles.get(block)?.unmount(),
  events,
  problems,
};
