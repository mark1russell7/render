// The telemetry of the blocks: one span and one duration for each mount and each update, and one error record for each
// problem. Each signal goes to the global providers of the OpenTelemetry API, in the scope of the runtime.

import { reportError, type ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE, ATTR_URL_PATH } from "@mark1russell7/otel-ts/semconv";
import { metrics, trace, type Attributes, type Context, type Counter, type Histogram, type Tracer } from "@opentelemetry/api";
import type { DrawPlan } from "../plan.ts";
import { ATTR_NODE_ID } from "./node-context.ts";
import { ATTR_MODULE_EXPORT, ATTR_MODULE_VERSION, DURATION_BOUNDS, moduleAttributes, RUNTIME_SCOPE } from "./telemetry.ts";

/** The name of the span of one mount: the load of the module and the first draw. */
export const MOUNT_SPAN = "page.block.mount";

/** The name of the span of one update of a block. */
export const UPDATE_SPAN = "page.block.update";

/** The names of the metrics of the blocks. Each one has the attribute of the view. */
export const BLOCK_METRICS = {
  /** The duration of each mount, in seconds, with the load of the module. A failed mount has the attribute `error.type`. */
  mountDuration: "page.block.mount.duration",
  /** The duration of each update, in seconds. A failed update has the attribute `error.type`. */
  updateDuration: "page.block.update.duration",
  /** The count of problems, by the attribute `error.type`. A module that does not load counts in the metric of the loader. */
  problems: "page.block.problems",
} as const;

/** The attribute of the name of a block in its page. Only a span and a log record have it. */
export const ATTR_BLOCK_ID = "page.block.id";

/** The attribute of the id of the component record that a block draws. */
export const ATTR_BLOCK_VIEW = "page.block.view";

/** The attribute of the reason of an update: `plan` or `theme`. */
export const ATTR_UPDATE_REASON = "page.block.update.reason";

/** The attribute of a mount that ended because the host unmounted the block first. */
export const ATTR_MOUNT_CANCELLED = "page.block.mount.cancelled";

/** The attribute of the table view in a block that failed. Its value is always true. */
export const ATTR_BLOCK_FALLBACK = "page.block.fallback";

/** The facts of a draw plan that the mount uses. */
export type BlockPart = Pick<DrawPlan, "block" | "view" | "module" | "version" | "props" | "data">;

/** The reason of an update: a new plan of the block, or a new theme of the page. */
export type UpdateReason = "plan" | "theme";

/** The bounds of the histogram of updates, in seconds. An update that fits in one frame takes less than 0.016 s. */
const UPDATE_BOUNDS = [0.0005, 0.001, 0.002, 0.004, 0.008, 0.016, 0.033, 0.05, 0.1, 0.25, 0.5, 1];

/** The instruments of one mounter. */
export interface BlockInstruments {
  readonly tracer: Tracer;
  readonly mountDuration: Histogram;
  readonly updateDuration: Histogram;
  readonly problems: Counter;
}

/** This function makes the instruments of one mounter from the global providers. */
export function blockInstruments(): BlockInstruments {
  const meter = metrics.getMeter(RUNTIME_SCOPE);
  return {
    tracer: trace.getTracer(RUNTIME_SCOPE),
    mountDuration: meter.createHistogram(BLOCK_METRICS.mountDuration, { description: "The duration of each mount of a block, with the load of its module", unit: "s", advice: { explicitBucketBoundaries: DURATION_BOUNDS } }),
    updateDuration: meter.createHistogram(BLOCK_METRICS.updateDuration, { description: "The duration of each update of a block", unit: "s", advice: { explicitBucketBoundaries: UPDATE_BOUNDS } }),
    problems: meter.createCounter(BLOCK_METRICS.problems, { description: "The problems of the mounted blocks of a page, by kind", unit: "{problem}" }),
  };
}

/** This function gives the attributes of a block for a span. */
export function blockAttributes(node: string, plan: BlockPart): Attributes {
  return { [ATTR_NODE_ID]: node, [ATTR_BLOCK_ID]: plan.block, [ATTR_BLOCK_VIEW]: plan.view, ...moduleAttributes(plan) };
}

/**
 * This function reports one problem of a block in the context `from`: an error record, its log record and the count. It
 * marks the span of `from` as failed for a mount and for an update only, because the other kinds have no span.
 */
export function reportBlockProblem(instruments: BlockInstruments, kind: string, error: Error, node: string, plan: BlockPart, from: Context): ErrorRecord {
  instruments.problems.add(1, { [ATTR_ERROR_TYPE]: kind, [ATTR_BLOCK_VIEW]: plan.view }, from);
  return reportError(error, {
    logger: RUNTIME_SCOPE,
    from,
    markSpan: kind === "mount" || kind === "update",
    attributes: {
      [ATTR_ERROR_TYPE]: kind,
      [ATTR_NODE_ID]: node,
      [ATTR_BLOCK_ID]: plan.block,
      [ATTR_BLOCK_VIEW]: plan.view,
      [ATTR_URL_PATH]: plan.module.href,
      [ATTR_MODULE_VERSION]: plan.version,
      [ATTR_MODULE_EXPORT]: plan.module.export,
    },
  });
}
