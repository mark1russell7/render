// The telemetry of the inspector itself. It has no node, so it is not in the records of the node that a person looks at.

import { metrics } from "@opentelemetry/api";

/** The name of the scope of each signal of the inspector. */
export const INSPECT_SCOPE = "@mark1russell7/render-page/inspect";

/** The names of the metrics of the inspector. */
export const INSPECT_METRICS = {
  /** The count of the panels that opened. */
  opens: "page.inspector.opens",
} as const;

/** This function counts one panel that opened. */
export function countOpen(): void {
  metrics.getMeter(INSPECT_SCOPE).createCounter(INSPECT_METRICS.opens, { description: "The telemetry panels of nodes that opened", unit: "{panel}" }).add(1);
}
