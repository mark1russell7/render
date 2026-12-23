// The page document of the inspector tests: two chart components of a catalog, a state field and one action. The unit
// tests and the browser tests use it.

import type { PageValue } from "../src/format.ts";

/** The metric of each draw of the bar chart of this host. */
export const DRAWS = "fixture.draws";

/** This function gives a page of a bar chart and a list of chips. A click on a bar writes its name in a state field. */
export function chartsValue(): PageValue {
  return {
    title: "Jobs",
    layout: { row: [{ block: "jobs" }, { block: "tags" }] },
    blocks: {
      jobs: { view: "chart.bars", title: "Jobs of a day", rows: { items: [{ name: "Build", value: 12 }, { name: "Test", value: 30 }] }, props: { label: "Jobs", limit: 1 } },
      tags: { view: "chart.chips", bind: "picked", showIf: { state: "tone" } },
    },
    bindings: { picked: { source: { kind: "state", name: "found" }, shape: "table", map: { rows: { fields: {} } } } },
    actions: [{ id: "pick", label: "Pick a job", on: { block: "jobs", event: "pick" }, command: { set: "found", value: { type: "lit", value: [{ name: "red" }] } } }],
    state: { found: { schema: { type: "array" }, initial: [{ name: "blue" }] }, tone: { schema: { type: ["string", "null"] }, initial: "a private text" } },
  };
}
