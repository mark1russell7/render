// The last records of each node of a page. The store takes the spans, the log records and the measurements of the page
// from the SDK of the host, and it keeps those that have the id of a node. It holds a fixed count of nodes and records.

import { recentSignals, type EmittedLogLike, type EndedSpanLike, type InspectorLog, type InspectorSpan, type RecentSignals } from "@mark1russell7/otel-ts/inspector";
import type { Attributes, Context, MeterProvider } from "@opentelemetry/api";
import { ATTR_NODE_ID, nodeIdOf } from "../runtime/node-context.ts";
import { changedMeter, type InstrumentFacts } from "../runtime/node-telemetry.ts";

/** The measurements of one node in one instrument with one set of attributes. */
export interface NodeMetric extends InstrumentFacts {
  readonly attributes: Attributes;
  /** The count of the measurements. */
  readonly count: number;
  /** The sum of the values. The sum of a gauge has no meaning, so read `last`. */
  readonly sum: number;
  /** The last value. */
  readonly last: number;
}

/** The last records of one node: the oldest first. */
export interface NodeRecords {
  readonly spans: readonly InspectorSpan[];
  readonly logs: readonly InspectorLog[];
  readonly metrics: readonly NodeMetric[];
}

/** The options of `nodeSignals`. */
export interface NodeSignalsOptions {
  /** The count of the spans, and the count of the log records, that the store keeps of each node. The default is 20. */
  readonly limit?: number;
  /** The count of nodes. A new node takes the place of the node whose last record is the oldest. The default is 200. */
  readonly nodes?: number;
  /** The count of metric rows of each node. A new row takes the place of the oldest row. The default is 50. */
  readonly metrics?: number;
}

/** A span at its start, with the parts that the store reads. */
export interface StartedSpanLike {
  readonly attributes: Readonly<Record<string, unknown>>;
}

/** The store of the last records of each node. */
export interface NodeSignals {
  /** The span processor. Add it to the tracer provider of the page. */
  readonly spanProcessor: { onStart(span: StartedSpanLike, from: Context): void; onEnd(span: EndedSpanLike & StartedSpanLike): void; forceFlush(): Promise<void>; shutdown(): Promise<void> };
  /** The log record processor. Add it to the logger provider of the page. */
  readonly logProcessor: { onEmit(record: EmittedLogLike & { readonly attributes?: Readonly<Record<string, unknown>> }, from?: Context): void; forceFlush(): Promise<void>; shutdown(): Promise<void> };
  /**
   * This function gives a meter provider that also counts each measurement for its node. Register the result as the
   * global provider in the place of `provider`. The metrics of `provider` do not get the id of the node.
   */
  meterProvider(provider: MeterProvider): MeterProvider;
  /** This function gives the last records of one node. A node with no record has empty lists. */
  of(node: string): NodeRecords;
}

/** The records of one node, while the store fills them. */
interface Kept {
  readonly recent: RecentSignals;
  readonly metrics: Map<string, NodeMetric>;
}

/** This function removes the oldest entries of a map until it has `limit` entries. A map keeps the order of its writes. */
const cut = (map: Map<string, unknown>, limit: number): void => {
  for (const key of map.keys()) {
    if (map.size <= limit) return;
    map.delete(key);
  }
};

/** This function gives the id of the node in the attributes of a record. */
const named = (attributes: Readonly<Record<string, unknown>> | undefined): string | undefined => {
  const id = attributes?.[ATTR_NODE_ID];
  return typeof id === "string" ? id : undefined;
};

/** The store sends nothing, so a flush and a stop have no work. */
const done = (): Promise<void> => Promise.resolve();

const limitOf = (name: string, value: number): number => {
  if (!Number.isInteger(value) || value < 1) throw new RangeError(`the option ${name} is ${value}: give a whole number of 1 or more`);
  return value;
};

/**
 * This function makes the store of the last records of each node. Give its parts to the SDK before the mount of the page.
 *
 * - A span or a log record has the node of its attribute `page.node.id`. With no attribute, it has the node of its context.
 * - A measurement has the node of its context. Its row has no id in its attributes.
 * - The store keeps no attribute of a span or a log record.
 */
export function nodeSignals(options: NodeSignalsOptions = {}): NodeSignals {
  const limit = limitOf("limit", options.limit ?? 20);
  const nodes = limitOf("nodes", options.nodes ?? 200);
  const rows = limitOf("metrics", options.metrics ?? 50);
  const kept = new Map<string, Kept>();
  const started = new WeakMap<object, string>();

  const keep = (node: string): Kept => {
    const found = kept.get(node) ?? { recent: recentSignals(limit), metrics: new Map() };
    // The write puts the node at the end of the map, so the first node is the one with the oldest record.
    kept.delete(node);
    kept.set(node, found);
    cut(kept, nodes);
    return found;
  };
  const count = (node: string, facts: InstrumentFacts, value: number, attributes: Attributes): void => {
    const { metrics } = keep(node);
    const key = JSON.stringify([facts.name, facts.kind, facts.unit, Object.entries(attributes).toSorted(([a], [b]) => (a < b ? -1 : 1))]);
    const last = metrics.get(key);
    metrics.delete(key);
    metrics.set(key, { ...facts, attributes, count: (last?.count ?? 0) + 1, sum: (last?.sum ?? 0) + value, last: value });
    cut(metrics, rows);
  };

  return {
    spanProcessor: {
      onStart(span, from) {
        const node = named(span.attributes) ?? nodeIdOf(from);
        if (node !== undefined) started.set(span, node);
      },
      onEnd(span) {
        const node = started.get(span) ?? named(span.attributes);
        if (node !== undefined) keep(node).recent.spanProcessor.onEnd(span);
      },
      forceFlush: done,
      shutdown: done,
    },
    logProcessor: {
      onEmit(record, from) {
        const node = named(record.attributes) ?? nodeIdOf(from);
        if (node !== undefined) keep(node).recent.logProcessor.onEmit(record);
      },
      forceFlush: done,
      shutdown: done,
    },
    meterProvider: (provider) => ({
      getMeter: (name, version, about) =>
        changedMeter(provider.getMeter(name, version, about), (measure, facts) => (value, attributes, from) => {
          measure(value, attributes, from);
          const node = nodeIdOf(from);
          if (node !== undefined) count(node, facts, value, { ...attributes });
        }),
    }),
    of(node) {
      const found = kept.get(node);
      return found === undefined ? { spans: [], logs: [], metrics: [] } : { spans: found.recent.spans(), logs: found.recent.logs(), metrics: [...found.metrics.values()] };
    },
  };
}
