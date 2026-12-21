// The layout of a page in the browser: rows, columns and tabs from the layout tree of the page, with one slot for each
// block. The order of the nodes is the order of the layout, so the reading order and the tab order stay correct when a
// row becomes a column. Tabs have the roles of a tab list, and the arrow keys move between them.

import { metrics, type Counter } from "@opentelemetry/api";
import type { LayoutNode, LayoutPath } from "../format.ts";
import { MARK_ATTRIBUTE, MISSING_ATTRIBUTE, NOTE_ATTRIBUTE, TITLE_ATTRIBUTE } from "./frame.ts";
import { RUNTIME_SCOPE } from "./telemetry.ts";

/** The attribute of the root element of a layout. */
export const LAYOUT_ATTRIBUTE = "data-page-layout";

/** The attribute of the slot of a block. Its value is the key of the block. The host mounts the block in the slot. */
export const SLOT_ATTRIBUTE = "data-page-slot";

/** The width in pixels under which a row becomes a column. */
export const ROW_BREAK_PX = 600;

/** The names of the metrics of the layout. */
export const LAYOUT_METRICS = {
  /** The count of the changes of a tab, by the attribute `page.layout.tab.cause`. */
  tabChanges: "page.layout.tab.changes",
} as const;

/**
 * The attribute of the cause of a change of a tab. The values are `click` (the pointer, or Enter and Space on a tab),
 * `key` (the arrow keys, Home and End) and `host` (the function `select`).
 */
export const ATTR_TAB_CAUSE = "page.layout.tab.cause";

/** The cause of a change of a tab. */
export type TabCause = "click" | "key" | "host";

/** The name of a tab list: its own words, or the id of an element of the same root that has the words. */
export type TabListName = { readonly label: string } | { readonly labelledBy: string };

/** The options of a layout. */
export interface LayoutOptions {
  /** The document of the page. The default is the global document. */
  readonly document?: Document;
  /** The prefix of the ids of the tabs and their panels. Two layouts in one document need two prefixes. The default is `page`. */
  readonly id?: string;
  /** This function gets each change of a tab from the reader, by the pointer or by the keyboard. */
  readonly onTab?: (path: LayoutPath, index: number) => void;
  /** This function gives the name of the tab list at a path, or undefined for a list with no name. */
  readonly tabListName?: (path: LayoutPath) => TabListName | undefined;
}

/** The layout of one page. */
export interface PageLayout {
  /** The root element of the layout. */
  readonly element: HTMLElement;
  /** This function gives the slot of a block, or undefined for a key that the layout does not have. */
  slot(block: string): HTMLElement | undefined;
  /** This function selects a tab of the tabs node at the path. It gives false when the path has no such tab. */
  select(path: LayoutPath, index: number): boolean;
  /** This function removes the layout and its slots. */
  remove(): void;
}

/**
 * This function gives the index of the tab that a key selects in a tab list of `count` tabs, or undefined for another
 * key. The arrow keys go to the next or the previous tab, and wrap at the ends. Home and End go to the first and the
 * last tab. In a list that reads from right to left (`rtl`), the left arrow goes to the next tab.
 */
export function tabKeyTarget(key: string, index: number, count: number, rtl = false): number | undefined {
  if (count < 1) return undefined;
  const step = (by: number): number => (index + by + count) % count;
  switch (key) {
    case "ArrowRight":
      return step(rtl ? -1 : 1);
    case "ArrowLeft":
      return step(rtl ? 1 : -1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return undefined;
  }
}

const CSS = `
[${LAYOUT_ATTRIBUTE}], [${LAYOUT_ATTRIBUTE}] [data-page-column], [${LAYOUT_ATTRIBUTE}] [role="tabpanel"] { display: grid; gap: 1rem; align-content: start; }
[${LAYOUT_ATTRIBUTE}] [data-page-row] { display: grid; gap: 1rem; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
@media (max-width: ${ROW_BREAK_PX - 0.02}px) { [${LAYOUT_ATTRIBUTE}] [data-page-row] { grid-auto-flow: row; grid-auto-columns: auto; } }
[${LAYOUT_ATTRIBUTE}] [role="tabpanel"][hidden] { display: none; }
[${LAYOUT_ATTRIBUTE}] [role="tablist"] { display: flex; flex-wrap: wrap; gap: 0.25rem; border-bottom: 1px solid var(--line); }
[${LAYOUT_ATTRIBUTE}] [role="tab"] { font: inherit; color: var(--ink); background: var(--bg); border: 0; border-bottom: 3px solid transparent; padding: 0.5em 0.75em; cursor: pointer; }
[${LAYOUT_ATTRIBUTE}] [role="tab"][aria-selected="true"] { border-bottom-color: var(--accent); }
[${LAYOUT_ATTRIBUTE}] [${TITLE_ATTRIBUTE}] { margin: 0 0 0.5rem; font-size: 1.125rem; }
[${LAYOUT_ATTRIBUTE}] [${NOTE_ATTRIBUTE}], [${LAYOUT_ATTRIBUTE}] [${MARK_ATTRIBUTE}] { margin: 0.5rem 0 0; color: var(--muted); }
[${LAYOUT_ATTRIBUTE}] [${MARK_ATTRIBUTE}="failed"] { color: var(--ink); }
[${LAYOUT_ATTRIBUTE}] [${MISSING_ATTRIBUTE}] { margin: 0 0 0.5rem; padding: 0.5em 0.75em; border: 1px solid var(--line); background: var(--soft); color: var(--ink); overflow-wrap: anywhere; }
[${LAYOUT_ATTRIBUTE}] [role="tab"]:focus-visible, [${LAYOUT_ATTRIBUTE}] [role="tabpanel"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

/** This function gives the text of a path for an id. */
const pathText = (path: LayoutPath): string => (path.length === 0 ? "root" : path.join("-"));

/** The style sheet of the layouts of each document. */
const sheets = new WeakMap<Document, CSSStyleSheet>();

/**
 * This function adds the style of the layout to the root of an element: the document or a shadow root. It gives false
 * for a detached element, which has no such root.
 */
const adoptStyle = (document: Document, element: Element): boolean => {
  const view = document.defaultView;
  const root = element.getRootNode();
  if (view === null || !(root instanceof view.Document || root instanceof view.ShadowRoot)) return false;
  let sheet = sheets.get(document);
  if (sheet === undefined) {
    sheet = new view.CSSStyleSheet();
    sheet.replaceSync(CSS);
    sheets.set(document, sheet);
  }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  return true;
};

/**
 * This function adds the style of a layout at once, or when a detached layout comes into a root. A resize observer
 * tells that time, because a detached element has no box. It gives the function that stops the wait.
 */
const styleLayout = (document: Document, element: Element): (() => void) => {
  const Observer = adoptStyle(document, element) ? undefined : document.defaultView?.ResizeObserver;
  if (Observer === undefined) return () => undefined;
  const observer = new Observer(() => {
    if (adoptStyle(document, element)) observer.disconnect();
  });
  observer.observe(element);
  return () => observer.disconnect();
};

/** One tab list in the layout. */
interface TabList {
  readonly tabs: readonly HTMLElement[];
  readonly panels: readonly HTMLElement[];
  selected: number;
}

/**
 * This function draws the layout of a page at the end of a container, with an empty slot for each block. Each tabs
 * node shows its first tab. The tab list follows the tabs pattern of WAI-ARIA. The list has one tab stop, and the arrow
 * keys, Home and End move in it. A key with Alt, Control or Meta stays with the browser. Each panel has the name of its
 * tab.
 *
 * A detached container gets the style of the layout when it comes into the document or into a shadow root.
 */
export function pageLayout(container: Element, layout: LayoutNode, options: LayoutOptions = {}): PageLayout {
  const document = options.document ?? globalThis.document;
  const prefix = options.id ?? "page";
  const slots = new Map<string, HTMLElement>();
  const lists = new Map<string, TabList>();
  const changes: Counter = metrics.getMeter(RUNTIME_SCOPE).createCounter(LAYOUT_METRICS.tabChanges, { description: "The changes of a tab of a page layout, by their cause", unit: "{change}" });

  const show = (list: TabList, index: number): void => {
    list.selected = index;
    list.tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    list.panels.forEach((panel, i) => {
      panel.hidden = i !== index;
    });
  };

  /** This function selects another tab of a list, and it counts the change. */
  const change = (list: TabList, index: number, cause: TabCause): void => {
    show(list, index);
    changes.add(1, { [ATTR_TAB_CAUSE]: cause });
  };

  const drawTabs = (node: Extract<LayoutNode, { tabs: unknown }>, path: LayoutPath): HTMLElement => {
    const box = document.createElement("div");
    box.setAttribute("data-page-tabs", "");
    const bar = document.createElement("div");
    bar.setAttribute("role", "tablist");
    const named = options.tabListName?.(path);
    if (named !== undefined) {
      if ("label" in named) bar.setAttribute("aria-label", named.label);
      else bar.setAttribute("aria-labelledby", named.labelledBy);
    }
    box.append(bar);
    const name = `${prefix}-${pathText(path)}`;
    const tabs: HTMLElement[] = [];
    const panels: HTMLElement[] = [];
    node.tabs.forEach(({ label, node: inner }, i) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.id = `${name}-tab-${i}`;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", `${name}-panel-${i}`);
      tab.textContent = label;
      const panel = document.createElement("div");
      panel.id = `${name}-panel-${i}`;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
      // A panel can start with no control, so the panel itself is a tab stop.
      panel.tabIndex = 0;
      panel.append(draw(inner, [...path, i]));
      tabs.push(tab);
      panels.push(panel);
    });
    bar.append(...tabs);
    box.append(...panels);
    const list: TabList = { tabs, panels, selected: 0 };
    lists.set(pathText(path), list);
    show(list, 0);

    const pick = (index: number, cause: "click" | "key"): void => {
      if (index !== list.selected) {
        change(list, index, cause);
        options.onTab?.(path, index);
      }
      if (cause === "key") tabs[index]?.focus();
    };
    bar.addEventListener("click", (event) => {
      const through = event.composedPath();
      const index = tabs.findIndex((tab) => through.includes(tab));
      if (index >= 0) pick(index, "click");
    });
    bar.addEventListener("keydown", (event) => {
      // Such a key is a command of the browser or of the system, for example Alt+ArrowLeft for the page before.
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const index = tabs.findIndex((tab) => tab === event.target);
      const rtl = document.defaultView?.getComputedStyle(bar).direction === "rtl";
      const next = index < 0 ? undefined : tabKeyTarget(event.key, index, tabs.length, rtl);
      if (next === undefined) return;
      event.preventDefault();
      pick(next, "key");
    });
    return box;
  };

  const draw = (node: LayoutNode, path: LayoutPath): HTMLElement => {
    if ("block" in node) {
      const slot = document.createElement("div");
      slot.setAttribute(SLOT_ATTRIBUTE, node.block);
      slots.set(node.block, slot);
      return slot;
    }
    if ("tabs" in node) return drawTabs(node, path);
    const row = "row" in node;
    const box = document.createElement("div");
    box.setAttribute(row ? "data-page-row" : "data-page-column", "");
    box.append(...(row ? node.row : node.column).map((child, i) => draw(child, [...path, i])));
    return box;
  };

  const element = document.createElement("div");
  element.setAttribute(LAYOUT_ATTRIBUTE, prefix);
  element.append(draw(layout, []));
  container.append(element);
  const stopStyle = styleLayout(document, element);

  return {
    element,
    slot: (block) => slots.get(block),
    select(path, index) {
      const list = lists.get(pathText(path));
      if (list === undefined || !Number.isInteger(index) || index < 0 || index >= list.tabs.length) return false;
      if (index !== list.selected) change(list, index, "host");
      return true;
    },
    remove() {
      stopStyle();
      element.remove();
      slots.clear();
      lists.clear();
    },
  };
}
