// The telemetry of a mounted page: one span and one duration from the start of the mount to the end of the first draw of
// each block, and one error record for each problem of the page itself. The blocks, the modules, the bindings and the
// actions have their own signals. Their first spans are children of the span of the page.

import { reportError, type ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE } from "@mark1russell7/otel-ts/semconv";
import { metrics, trace, type Context, type Counter, type Histogram, type Tracer } from "@opentelemetry/api";
import { ATTR_BLOCK_ID } from "./block-telemetry.ts";
import { ATTR_NODE_ID } from "./node-context.ts";
import { DURATION_BOUNDS, RUNTIME_SCOPE } from "./telemetry.ts";

/** The name of the span of one mount of a page. */
export const PAGE_SPAN = "page.mount";

/** The names of the metrics of a mounted page. */
export const PAGE_METRICS = {
  /**
   * The duration of each mount of a page, in seconds, to the end of the first draw of each block. A page that did not
   * mount has the kind of the problem as `error.type`. A page with a block that shows its fallback has the value `block`.
   */
  mountDuration: "page.mount.duration",
  /** The count of problems of the page itself, by the attribute `error.type`. */
  problems: "page.mount.problems",
} as const;

/** The attribute of the count of the blocks of a page. */
export const ATTR_PAGE_BLOCKS = "page.blocks";

/** The attribute of a mount that ended because the host unmounted the page first. */
export const ATTR_PAGE_CANCELLED = "page.mount.cancelled";

/** The instruments of one page. */
export interface PageInstruments {
  readonly tracer: Tracer;
  readonly mountDuration: Histogram;
  readonly problems: Counter;
}

/** This function makes the instruments of one page from the global providers. */
export function pageInstruments(): PageInstruments {
  const meter = metrics.getMeter(RUNTIME_SCOPE);
  return {
    tracer: trace.getTracer(RUNTIME_SCOPE),
    mountDuration: meter.createHistogram(PAGE_METRICS.mountDuration, { description: "The duration of each mount of a page, to the first draw of each block", unit: "s", advice: { explicitBucketBoundaries: DURATION_BOUNDS } }),
    problems: meter.createCounter(PAGE_METRICS.problems, { description: "The problems of a page that are not of its modules, blocks, bindings or actions, by kind", unit: "{problem}" }),
  };
}

/**
 * This function reports one problem of a page in the context `from`: the count, an error record and its log record. It
 * marks the span of the page as failed only for a page that does not mount. One missing view does not fail the page.
 */
export function reportPageProblem(instruments: PageInstruments, kind: string, error: Error, from: Context, block?: { readonly id: string; readonly node: string }): ErrorRecord {
  instruments.problems.add(1, { [ATTR_ERROR_TYPE]: kind }, from);
  return reportError(error, {
    logger: RUNTIME_SCOPE,
    from,
    markSpan: block === undefined,
    attributes: { [ATTR_ERROR_TYPE]: kind, ...(block === undefined ? {} : { [ATTR_NODE_ID]: block.node, [ATTR_BLOCK_ID]: block.id }) },
  });
}
