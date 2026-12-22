// The panel of one node: the context inspector of otel-ts with the ids, the data scope, the spans and the log records of
// the node, and a table of its metrics. The panel reads the node again each second while it is open.

import { reportError } from "@mark1russell7/otel-ts/error";
import { CONTEXT_INSPECTOR_TAG, defineContextInspector, type ContextInspectorElement } from "@mark1russell7/otel-ts/inspector-view";
import type { NodeInspection } from "./facts.ts";
import type { NodeMetric } from "./signals.ts";
import { INSPECT_SCOPE } from "./telemetry.ts";

/** The attribute of the panel. Its value is the id of the node. */
export const PANEL_ATTRIBUTE = "data-page-inspector";

/** The place of the panel, and the colors of the context inspector in it. A host changes them with `::part` or a style. */
const PANEL_STYLE =
  "position:fixed;inset-inline-end:12px;inset-block-end:12px;z-index:2147483000;box-sizing:border-box;width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;display:grid;gap:8px;padding:12px;border:1px solid light-dark(#d9dbe1,#343843);border-radius:8px;background:light-dark(#ffffff,#16181d);color:light-dark(#1b1d24,#e8e9ee);font:13px/1.4 system-ui,sans-serif;overflow-wrap:anywhere";

/** The options of `openPanel`. */
export interface PanelOptions {
  readonly document: Document;
  /** The element that gets the panel. */
  readonly parent: HTMLElement;
  /** The id of the node. */
  readonly node: string;
  /** The name of the node for a person: the title or the key of its block. */
  readonly name: string;
  /** This function reads the node. It gives undefined when the page has no such block. */
  readonly read: () => NodeInspection | undefined;
  /** The time between two reads, in milliseconds. */
  readonly refreshMs: number;
  /** The panel starts this function one time, after it closed. */
  readonly onClose: () => void;
}

/** This function gives the text of an amount: at most four digits after the point, with no zeros at the end. */
const amount = (value: number): string => String(Number(value.toFixed(4)));

/** The cells of one row of metrics. A gauge has no sum. */
const cellsOf = ({ name, unit, kind, attributes, count, sum, last }: NodeMetric): readonly string[] => [
  unit === "" ? name : `${name} (${unit})`,
  Object.entries(attributes).map(([key, value]) => `${key}=${String(value)}`).join(", "),
  String(count),
  kind === "gauge" ? "" : amount(sum),
  amount(last),
];

/** This function opens the panel of one node and gives it the focus. The result closes the panel. */
export function openPanel({ document, parent, node, name, read, refreshMs, onClose }: PanelOptions): () => void {
  defineContextInspector();
  const make = (tag: string, text = ""): HTMLElement => {
    const made = document.createElement(tag);
    if (text !== "") made.textContent = text;
    return made;
  };
  const panel = make("section");
  panel.setAttribute(PANEL_ATTRIBUTE, node);
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", `Telemetry of ${name}`);
  panel.setAttribute("tabindex", "-1");
  panel.style.cssText = PANEL_STYLE;
  const heading = make("h2", `Telemetry of ${name}`);
  heading.style.cssText = "margin:0;font-size:14px";
  const metrics = make("div");
  const inspector = document.createElement(CONTEXT_INSPECTOR_TAG) as HTMLElement & Pick<ContextInspectorElement, "read">;
  inspector.setAttribute("refresh-ms", String(refreshMs));

  const row = (tag: "th" | "td", cells: readonly string[]): HTMLElement => {
    const made = make("tr");
    made.append(...cells.map((text) => {
      const cell = make(tag, text);
      if (tag === "th") cell.setAttribute("scope", "col");
      cell.style.cssText = "text-align:start;vertical-align:top;padding:3px 6px 3px 0";
      return cell;
    }));
    return made;
  };
  const drawMetrics = (rows: readonly NodeMetric[]): void => {
    if (rows.length === 0) {
      metrics.replaceChildren(make("p", "No metric"));
      return;
    }
    const table = make("table");
    table.append(make("caption", "Metrics"), row("th", ["Name", "Attributes", "Count", "Sum", "Last"]), ...rows.map((metric) => row("td", cellsOf(metric))));
    metrics.replaceChildren(table);
  };

  let reported = false;
  const readNow = (): NodeInspection["context"] => {
    try {
      const inspection = read();
      if (inspection === undefined) throw new Error(`the page has no block for the node ${node}`);
      drawMetrics(inspection.metrics);
      return inspection.context;
    } catch (error) {
      // The panel reads each second, so one fault gives one record. The inspector shows the words of each error.
      if (!reported) reportError(error, { logger: INSPECT_SCOPE, markSpan: false });
      reported = true;
      throw error;
    }
  };

  let open = true;
  const close = (): void => {
    if (!open) return;
    open = false;
    panel.remove();
    onClose();
  };
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  panel.addEventListener("otel-inspector-close", close);
  panel.append(heading, inspector, metrics);
  parent.append(panel);
  inspector.read = readNow;
  panel.focus();
  return close;
}
