// The inspection of one node: its ids, its data scope and its last records, as data. The panel shows this data, and a
// host can send it to a tool of its own. The inspection has the names of the state fields that a block reads. It does
// not have their values, because a field can hold the words of a person.

import { contextKeyRules } from "@mark1russell7/otel-ts/context";
import { readContext, type ContextInspection } from "@mark1russell7/otel-ts/inspector";
import { ATTR_URL_PATH } from "@mark1russell7/otel-ts/semconv";
import { ROOT_CONTEXT } from "@opentelemetry/api";
import type { PageValue } from "../format.ts";
import type { BlockPlan } from "../plan.ts";
import { ATTR_ACTION_ID, ATTR_BINDING_ID, ATTR_BINDING_SOURCE } from "../runtime/action-telemetry.ts";
import { ATTR_BLOCK_ID, ATTR_BLOCK_VIEW } from "../runtime/block-telemetry.ts";
import { nodeContext } from "../runtime/node-context.ts";
import type { MountedPage } from "../runtime/page.ts";
import { bindingReads } from "../runtime/state.ts";
import { ATTR_MODULE_VERSION } from "../runtime/telemetry.ts";
import type { NodeMetric, NodeSignals } from "./signals.ts";

/** The name of the source of the facts that come from the page. */
export const PAGE_SOURCE = "page";

/** The facts of a node that no span has. The inspection shows them next to the attributes. */
export const NODE_FACTS = {
  /** `draw`, `missing` or `hidden`: the kind of the plan of the block at this moment. */
  plan: "page.block.plan",
  /** The name of the source of the binding of the block, for example a procedure. */
  source: "page.binding.source.name",
  /** The shape of the data of the binding. */
  shape: "page.binding.shape",
  /** The names of the state fields that the block and its binding read. */
  fields: "page.state.fields",
} as const;

/** The parts of a mounted page that the inspection reads. */
export type InspectedPage = Pick<MountedPage, "value" | "plan" | "nodeId">;

/** The inspection of one node. */
export interface NodeInspection {
  /** The id of the node. */
  readonly node: string;
  /** The ids and the data scope of the node, its context keys, and its last spans and log records. */
  readonly context: ContextInspection;
  /** The measurements of the node, by instrument. */
  readonly metrics: readonly NodeMetric[];
}

/** This function gives the ids and the data scope of one block. A fact that the block does not have is absent. */
export function nodeFacts(value: PageValue, plan: BlockPlan): Readonly<Record<string, string>> {
  const { block: key } = plan;
  const block = value.blocks[key];
  const bind = block?.bind;
  const binding = bind === undefined ? undefined : value.bindings[bind];
  const condition = block?.showIf;
  const fields = new Set(binding === undefined ? [] : bindingReads(binding, Object.keys(value.state)));
  if (condition !== undefined && "state" in condition) fields.add(condition.state);
  const actions = value.actions.filter(({ on }) => on?.block === key).map(({ id }) => id);
  return {
    [ATTR_BLOCK_ID]: key,
    [NODE_FACTS.plan]: plan.kind,
    ...(block === undefined ? {} : { [ATTR_BLOCK_VIEW]: block.view }),
    ...(plan.kind === "draw" ? { [ATTR_URL_PATH]: plan.module.href, [ATTR_MODULE_VERSION]: plan.version } : {}),
    ...(bind === undefined ? {} : { [ATTR_BINDING_ID]: bind }),
    ...(binding === undefined ? {} : { [ATTR_BINDING_SOURCE]: binding.source.kind, [NODE_FACTS.source]: binding.source.name, [NODE_FACTS.shape]: binding.shape }),
    ...(fields.size === 0 ? {} : { [NODE_FACTS.fields]: [...fields].join(", ") }),
    ...(actions.length === 0 ? {} : { [ATTR_ACTION_ID]: actions.join(", ") }),
  };
}

/**
 * This function gives the inspection of one node of a mounted page. It has the records of that node only. A key with no
 * block gives `undefined`.
 */
export function inspectNode(page: InspectedPage, block: string, signals: Pick<NodeSignals, "of">): NodeInspection | undefined {
  const plan = page.plan(block);
  if (plan === undefined) return undefined;
  const node = page.nodeId(block);
  const { spans, logs, metrics } = signals.of(node);
  const values = nodeFacts(page.value, plan);
  // The inspection is of the node, not of the caller. Thus it starts from an empty context.
  const from = nodeContext(node, ROOT_CONTEXT);
  const context = readContext({
    from,
    keys: Object.keys(values),
    // The keys of the host have no value here, and that is no fault of the node.
    optional: contextKeyRules().map(({ key }) => key),
    sources: [{ name: PAGE_SOURCE, values }],
    recent: { spans: () => spans, logs: () => logs },
    limit: Math.max(spans.length, logs.length),
  });
  return { node, context, metrics };
}
