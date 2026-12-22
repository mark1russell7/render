// @mark1russell7/render-page/inspect: the telemetry of one node of a page. `nodeSignals` keeps the last spans, log
// records and metrics of each node. `nodeRing` adds the action Telemetry to an action ring on each block, and the action
// opens a panel with the context and the records of that block only. `inspectNode` gives the same facts as data.

export { NODE_FACTS, PAGE_SOURCE, inspectNode, nodeFacts, type InspectedPage, type NodeInspection } from "./facts.ts";
export { PANEL_ATTRIBUTE } from "./panel.ts";
export { TELEMETRY_ACTION, nodeRing, type NodeRing, type NodeRingOptions } from "./ring.ts";
export { nodeSignals, type NodeMetric, type NodeRecords, type NodeSignals, type NodeSignalsOptions, type StartedSpanLike } from "./signals.ts";
export { INSPECT_METRICS, INSPECT_SCOPE } from "./telemetry.ts";
