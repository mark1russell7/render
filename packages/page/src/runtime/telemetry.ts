// The telemetry of the loader: one span and one duration for each import, and one error record for each problem. Each
// signal goes to the global providers of the OpenTelemetry API. With no SDK in the page, the signals go nowhere.

import { reportError, type ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE, ATTR_URL_PATH } from "@mark1russell7/otel-ts/semconv";
import { metrics, trace, type Attributes, type Context, type Counter, type Histogram, type Tracer } from "@opentelemetry/api";
import type { ModuleRef } from "./address.ts";

/** The name of the scope of each signal of the runtime. */
export const RUNTIME_SCOPE = "@mark1russell7/render-page/runtime";

/** The name of the span of one import. */
export const LOAD_SPAN = "page.module.load";

/** The names of the metrics of the loader. */
export const LOAD_METRICS = {
  /** The duration of each import, in seconds. A failed import has the attribute `error.type`. */
  duration: "page.module.load.duration",
  /** The count of problems, by the attribute `error.type`: the kind of the problem. */
  problems: "page.module.problems",
} as const;

/** The attribute of the version of a module. The path of the module has the name `url.path` of the conventions. */
export const ATTR_MODULE_VERSION = "page.module.version";

/** The attribute of the export of a module that a plan names. */
export const ATTR_MODULE_EXPORT = "page.module.export";

/** The bounds of the histogram of durations, in seconds: the bounds of the HTTP metrics of the conventions. */
export const DURATION_BOUNDS: number[] = [0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10];

/** The instruments of one loader. */
export interface LoadInstruments {
  readonly tracer: Tracer;
  readonly duration: Histogram;
  readonly problems: Counter;
}

/** This function makes the instruments of one loader from the global providers. */
export function loadInstruments(): LoadInstruments {
  const meter = metrics.getMeter(RUNTIME_SCOPE);
  return {
    tracer: trace.getTracer(RUNTIME_SCOPE),
    duration: meter.createHistogram(LOAD_METRICS.duration, { description: "The duration of each import of a module of a page", unit: "s", advice: { explicitBucketBoundaries: DURATION_BOUNDS } }),
    problems: meter.createCounter(LOAD_METRICS.problems, { description: "The modules of a page that the page cannot use, by the kind of the problem", unit: "{problem}" }),
  };
}

/** This function gives the attributes of a module for a span. */
export function moduleAttributes(plan: ModuleRef): Attributes {
  return { [ATTR_URL_PATH]: plan.module.href, [ATTR_MODULE_VERSION]: plan.version };
}

/**
 * This function reports one problem in the context `from`: an error record, its log record and the count. It gives the
 * error record, with the trace link. It marks only the span of a failed import. The other problems have no span of
 * their own, and the span of the caller does not fail with one module.
 */
export function reportProblem(instruments: LoadInstruments, kind: string, error: Error, plan: ModuleRef, from: Context): ErrorRecord {
  instruments.problems.add(1, { [ATTR_ERROR_TYPE]: kind }, from);
  return reportError(error, {
    logger: RUNTIME_SCOPE,
    from,
    markSpan: kind === "import",
    attributes: {
      [ATTR_ERROR_TYPE]: kind,
      [ATTR_URL_PATH]: plan.module.href,
      [ATTR_MODULE_VERSION]: plan.version,
      [ATTR_MODULE_EXPORT]: plan.module.export,
    },
  });
}
