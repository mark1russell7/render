// The telemetry of the start of a page: the span from the start to the mount, the load of the runtime, and the early
// reads by their end. The span of the mount and the first calls of the host are children of the span of the start.

import { metrics, trace, type Counter, type Histogram, type Tracer } from "@opentelemetry/api";
import { DURATION_BOUNDS, RUNTIME_SCOPE } from "../runtime/telemetry.ts";

/** The name of the span of one start of a page. */
export const START_SPAN = "page.start";

/** The name of the span of one early read: the call of the host for the first read of a binding. */
export const EARLY_READ_SPAN = "page.start.read";

/** The names of the metrics of the start of a page. */
export const START_METRICS = {
  /** The duration of the load of the runtime, in seconds. A failed load has the attribute `error.type`. */
  runtimeDuration: "page.start.runtime.duration",
  /** The count of early reads, by the attribute `page.start.read.outcome`. */
  reads: "page.start.reads",
} as const;

/** The attribute of the end of an early read: `used` or `dropped`. Many dropped reads show a wrong guess. */
export const ATTR_EARLY_READ_OUTCOME = "page.start.read.outcome";

/** The instruments of the start of one page. */
export interface StartInstruments {
  readonly tracer: Tracer;
  readonly runtimeDuration: Histogram;
  readonly reads: Counter;
}

/** This function makes the instruments of one start from the global providers. */
export function startInstruments(): StartInstruments {
  const meter = metrics.getMeter(RUNTIME_SCOPE);
  return {
    tracer: trace.getTracer(RUNTIME_SCOPE),
    runtimeDuration: meter.createHistogram(START_METRICS.runtimeDuration, { description: "The duration of the load of the runtime of a page", unit: "s", advice: { explicitBucketBoundaries: DURATION_BOUNDS } }),
    reads: meter.createCounter(START_METRICS.reads, { description: "The reads of bindings that started before the runtime, by their end", unit: "{read}" }),
  };
}
