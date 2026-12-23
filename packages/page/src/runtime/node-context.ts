// The context key of a node of a page. A node is one block of one mounted page. Each span, each log record and each
// measurement of a component gets the context of its node, so a tool can show the records of one node only. The key does
// not go into the baggage, and it is not an attribute of a metric.

import { contextValue, contextWith, defineContextKeys } from "@mark1russell7/otel-ts/context";
import { context, type Context } from "@opentelemetry/api";

/** The context key of the id of a node, and the attribute with that id. Only a span and a log record have the attribute. */
export const ATTR_NODE_ID = "page.node.id";

/** The rule of the key. The key of a block has 64 characters at most. The host gives the id of the page. */
const NODE_KEY = { [ATTR_NODE_ID]: { cardinality: "high", propagate: "none", maxLength: 1024 } } as const;

/** This function gives the id of a node: the prefix of the ids of its page, and the key of its block. */
export const nodeId = (page: string, block: string): string => `${page}/${block}`;

/**
 * This function gives the context `from` with the id of a node. The default of `from` is the active context. The first
 * call defines the context key, so an import of the runtime changes no global.
 */
export function nodeContext(id: string, from: Context = context.active()): Context {
  defineContextKeys(NODE_KEY);
  return contextWith({ [ATTR_NODE_ID]: id }, from);
}

/** This function gives the id of the node of a context. A context that is not of a node gives `undefined`. */
export function nodeIdOf(from: Context = context.active()): string | undefined {
  defineContextKeys(NODE_KEY);
  return contextValue(ATTR_NODE_ID, from);
}
