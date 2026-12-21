// The host of the fixture page of ten blocks: the layout with a row, a column and tabs, the live region, the preload
// links, and the mount of each block. The browser tests of the keyboard, the axe check and the load budget use it.

import type { DrawPlan, LayoutNode, LayoutPath } from "../src/index.ts";
import { addPreloadLinks, blockMounter, liveRegion, moduleLoader, pageLayout, preloadLinks, readTheme, REDUCED_MOTION, type BlockHandle, type Theme } from "../src/runtime/index.ts";

/** The parts of the page that a test uses. */
export interface LayoutFixture {
  /** The time from the start of the navigation to the end of the mount of the ten blocks, in milliseconds. */
  readyMs?: number;
  /** The events of the blocks: the block, the event and the payload. */
  readonly events: unknown[][];
  /** The tab changes of the reader: the path of the tabs node and the index of the tab. */
  readonly tabs: [LayoutPath, number][];
  readonly problems: string[];
  /** Each text that the live region got. */
  readonly live: string[];
  /** This function gives a counter a new value. */
  count(block: string, value: number): void;
  /** This function draws a layout with a tab list in a detached element, then adds the element to a new shadow root. */
  detached(): void;
}

declare global {
  interface Window {
    layoutFixture: LayoutFixture;
  }
}

if (document.readyState !== "complete") await new Promise((done) => addEventListener("load", done, { once: true }));
performance.mark("host-start");

const gauge = (label: string, level: number) => ({ module: "gauge", export: "mountGauge", props: { label, level } });
const query = new URLSearchParams(location.search);
const countUpMs = Number(query.get("countup") ?? "600");
const counter = (label: string, value: number) => ({ module: "counter", export: "mountCounter", props: { label, value, countUpMs } });
const table = (part: string) => ({ module: "table", export: "mountTable", props: {}, data: { [part]: [{ service: "api", load: 3 }, { service: "web", load: 5 }] } });

/** The ten blocks of the page, by their keys. */
const BLOCKS: Readonly<Record<string, { module: string; export: string; props: unknown; data?: unknown }>> = {
  api: gauge("API load", 3),
  web: gauge("Web load", 5),
  requests: counter("Requests", 42),
  errors: counter("Errors", 7),
  users: counter("Users", 18),
  queue: counter("Queue", 64),
  db: gauge("Database load", 2),
  cache: gauge("Cache load", 4),
  services: table("services"),
  hosts: table("hosts"),
};

const LAYOUT: LayoutNode = {
  column: [
    { row: [{ block: "api" }, { block: "web" }] },
    {
      tabs: [
        { label: "Counts", node: { row: [{ block: "requests" }, { block: "errors" }, { block: "users" }, { block: "queue" }] } },
        { label: "Stores", node: { column: [{ block: "db" }, { block: "cache" }] } },
        { label: "Tables", node: { row: [{ block: "services" }, { block: "hosts" }] } },
      ],
    },
  ],
};

const plan = (key: string): DrawPlan => {
  const block = BLOCKS[key];
  if (block === undefined) throw new Error(`the page has no block ${key}`);
  return {
    kind: "draw",
    block: key,
    slot: [],
    view: `fixture.${block.module}`,
    major: 1,
    module: { href: `/shared/${block.module}.js`, export: block.export },
    version: "1.0.0",
    props: block.props,
    ...(block.data === undefined ? {} : { data: block.data }),
  };
};

const theme = (): Theme => {
  const read = readTheme(document.documentElement);
  if (read.tag === "err") throw new Error(`the token file has no ${read.error.join(", ")}`);
  return read.value;
};

const gap = Number(query.get("gap") ?? "2000");
const fixture: LayoutFixture = { events: [], tabs: [], problems: [], live: [], count: () => undefined, detached: () => undefined };
window.layoutFixture = fixture;

const live = liveRegion({ gapMs: gap });
new MutationObserver(() => fixture.live.push(live.element.textContent ?? "")).observe(live.element, { childList: true });

const host = { base: "" };
const plans = Object.keys(BLOCKS).map(plan);
addPreloadLinks(document, preloadLinks(plans, host));
const mounter = blockMounter({
  loader: moduleLoader(host),
  theme: theme(),
  live,
  onEvent: (...event) => void fixture.events.push(event),
  onProblem: ({ kind, words }) => void fixture.problems.push(`${kind}: ${words}`),
});

// The three causes of a theme change: the choice of the reader, and the two settings of the system.
const change = (): void => mounter.setTheme(theme());
new MutationObserver(change).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", change);
matchMedia(REDUCED_MOTION).addEventListener("change", change);

const layout = pageLayout(document.querySelector("main") as HTMLElement, LAYOUT, {
  onTab: (path, index) => void fixture.tabs.push([path, index]),
  tabListName: () => ({ label: "Service views" }),
});
fixture.detached = () => {
  const box = document.createElement("div");
  pageLayout(box, { tabs: [{ label: "Later", node: { block: "later" } }] }, { id: "later", tabListName: () => ({ label: "Later views" }) });
  const section = document.createElement("section");
  document.querySelector("main")?.append(section);
  section.attachShadow({ mode: "open" }).append(box);
};
const handles = new Map<string, BlockHandle>();
for (const p of plans) {
  const slot = layout.slot(p.block);
  if (slot !== undefined) handles.set(p.block, mounter.mount(slot, p));
}
performance.mark("mounts-started");

fixture.count = (block, value) => {
  const base = plan(block);
  handles.get(block)?.update({ ...base, props: { ...(base.props as object), value } });
};

await Promise.all([...handles.values()].map((h) => h.ready));
fixture.readyMs = performance.now();
performance.mark("page-ready");
