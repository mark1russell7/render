// The page of code: the blocks of `SERVICE_PAGE`, drawn by hand with no runtime. It imports its components, and it has
// its own tabs, style and reads. The load test compares the page of a document with it.

import type { Mount, MountInput, Mounted, Theme } from "../src/runtime/contract.ts";
import { readRows, startLoad, styled } from "./load-fixture.ts";
import { mountCounter } from "./modules/counter.ts";
import { mountGauge } from "./modules/gauge.ts";
import { mountTable } from "./modules/table.ts";

const fixture = startLoad();
await styled();

const theme = { scheme: "light", tokens: {} } as unknown as Theme;
const main = document.querySelector("main") as HTMLElement;

const box = (parent: Element, name: string): HTMLElement => {
  const element = document.createElement("div");
  element.className = name;
  parent.append(element);
  return element;
};

/** This function mounts a component in a new shadow root. The tokens of the page go into the root by inheritance. */
const draw = <P, D>(parent: Element, mount: Mount<P, D>, props: P, data?: D, emit: MountInput["emit"] = () => undefined): Mounted<P, D> => {
  const root = box(parent, "block").attachShadow({ mode: "open" });
  const addStyle = (css: string): void => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  };
  return mount(root, { props, theme, emit, addStyle, announce: () => undefined, ...(data === undefined ? {} : { data }) });
};

const column = box(main, "column");
const top = box(column, "row");
const tabs = box(column, "tabs");
const list = box(tabs, "list");
list.setAttribute("role", "tablist");
const panels = ["Tables", "Counts", "Stores"].map((label, i) => {
  const tab = document.createElement("button");
  tab.type = "button";
  tab.textContent = label;
  tab.setAttribute("role", "tab");
  list.append(tab);
  const panel = box(tabs, i === 2 ? "column" : "row");
  panel.setAttribute("role", "tabpanel");
  panel.hidden = i !== 0;
  tab.addEventListener("click", () => panels.forEach((p) => (p.hidden = p !== panel)));
  return panel;
}) as [HTMLElement, HTMLElement, HTMLElement];
const [tables, countPanel, stores] = panels;

const titled = (title: string): HTMLElement => {
  const block = box(tables, "titled");
  const heading = document.createElement("h2");
  heading.textContent = title;
  block.append(heading);
  return block;
};

type Rows = Readonly<Record<string, Awaited<ReturnType<typeof readRows>>>>;
const services = draw<unknown, Rows>(titled("Services"), mountTable, {});
const hosts = draw<unknown, Rows>(titled("Hosts"), mountTable, {});
const showServices = async (least: number): Promise<void> => services.update({ props: {}, theme, data: { rows: (await readRows("services")).filter((row) => row.load >= least) } });

draw(top, mountGauge, { label: "API load", level: 3 }, undefined, (_event, payload) => void showServices((payload as { readonly level: number }).level));
draw(top, mountGauge, { label: "Web load", level: 5 });
for (const [label, value] of [["Requests", 42], ["Errors", 7], ["Users", 18], ["Queue", 64]] as const) draw(countPanel, mountCounter, { label, value });
draw(stores, mountGauge, { label: "Database load", level: 2 });
draw(stores, mountGauge, { label: "Cache load", level: 4 });

await Promise.all([showServices(0), readRows("hosts").then((rows) => hosts.update({ props: {}, theme, data: { rows } }))]);
fixture.readyMs = performance.now();
