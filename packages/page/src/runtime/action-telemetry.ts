// The telemetry of the page state: one span and one duration for each action run and each read of a binding, and one
// error record for each problem. Each signal goes to the global providers of the OpenTelemetry API, in the scope of the
// runtime. The span of a run is the active span while the call of the host runs, so the trace goes with the call.

import { reportError, type ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE } from "@mark1russell7/otel-ts/semconv";
import { metrics, trace, type Attributes, type Context, type Counter, type Histogram, type Tracer } from "@opentelemetry/api";
import { RUNTIME_SCOPE } from "./telemetry.ts";

/** The name of the span of one run of an action. */
export const ACTION_SPAN = "page.action.run";

/** The name of the span of one read of a binding. */
export const BINDING_SPAN = "page.binding.read";

/** The names of the metrics of the page state. */
export const STATE_METRICS = {
  /** The duration of each action run, in seconds, with the call. A run that failed has the attribute `error.type`. */
  actionDuration: "page.action.duration",
  /** The duration of each read of a binding, in seconds. A failed read has the attribute `error.type`. */
  bindingDuration: "page.binding.read.duration",
  /** The count of problems of the actions and the bindings, by the attribute `error.type`. */
  problems: "page.state.problems",
} as const;

/** The attribute of the id of an action. Only a span and a log record have it. */
export const ATTR_ACTION_ID = "page.action.id";

/** The attribute of the command of an action: `call` or `set`. */
export const ATTR_ACTION_COMMAND = "page.action.command";

/** The attribute of the procedure of a call. Only a span and a log record have it. */
export const ATTR_ACTION_PROCEDURE = "page.action.procedure";

/** The attribute of the key of a binding. Only a span and a log record have it. */
export const ATTR_BINDING_ID = "page.binding.id";

/** The attribute of the kind of the source of a binding. */
export const ATTR_BINDING_SOURCE = "page.binding.source";

/** The attribute of a run or a read whose result came after a newer one. The runtime dropped the result. */
export const ATTR_STALE = "page.state.stale";

/** The bounds of the histograms, in seconds: a set takes less than 1 ms, and a call can take seconds. */
const STATE_BOUNDS = [0.0005, 0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

/** The instruments of one page state. */
export interface StateInstruments {
  readonly tracer: Tracer;
  readonly actionDuration: Histogram;
  readonly bindingDuration: Histogram;
  readonly problems: Counter;
}

/** This function makes the instruments of one page state from the global providers. */
export function stateInstruments(): StateInstruments {
  const meter = metrics.getMeter(RUNTIME_SCOPE);
  return {
    tracer: trace.getTracer(RUNTIME_SCOPE),
    actionDuration: meter.createHistogram(STATE_METRICS.actionDuration, { description: "The duration of each run of an action of a page, with its call", unit: "s", advice: { explicitBucketBoundaries: STATE_BOUNDS } }),
    bindingDuration: meter.createHistogram(STATE_METRICS.bindingDuration, { description: "The duration of each read of a binding of a page", unit: "s", advice: { explicitBucketBoundaries: STATE_BOUNDS } }),
    problems: meter.createCounter(STATE_METRICS.problems, { description: "The problems of the actions and the bindings of a page, by kind", unit: "{problem}" }),
  };
}

/**
 * This function reports one problem in the context `from`: the count, an error record and its log record. It marks the
 * span of `from` as failed. The attributes of the count are only the low-cardinality ones: `error.type` and `extra`.
 */
export function reportStateProblem(instruments: StateInstruments, kind: string, error: Error, from: Context, extra: Attributes, detail: Readonly<Record<string, string>>): ErrorRecord {
  instruments.problems.add(1, { [ATTR_ERROR_TYPE]: kind, ...extra }, from);
  const attributes: Record<string, string | number | boolean> = { [ATTR_ERROR_TYPE]: kind, ...detail };
  for (const [key, value] of Object.entries(extra)) if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") attributes[key] = value;
  return reportError(error, { logger: RUNTIME_SCOPE, from, markSpan: true, attributes });
}
