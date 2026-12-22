// The telemetry of one component. The tracer, the meter and the logger of a component put each record in the context of
// its node. Thus a record of a timer or a click listener has the node too, also in a page with no context manager.

import { context, type Attributes, type Context, type Meter, type MetricOptions, type Span, type SpanOptions, type Tracer } from "@opentelemetry/api";
import type { ComponentLogger, ComponentTelemetry } from "./component.ts";
import { ATTR_NODE_ID, nodeContext } from "./node-context.ts";

/** One measurement of an instrument: its value, its attributes and its context. */
export type Measure = (value: number, attributes: Attributes | undefined, from: Context) => void;

/** The facts of an instrument that a measurement needs. */
export interface InstrumentFacts {
  readonly kind: "counter" | "updowncounter" | "gauge" | "histogram";
  readonly name: string;
  readonly unit: string;
}

/**
 * This function gives a meter whose synchronous instruments send each measurement through `change`. An observable
 * instrument has no context of a caller, because the reader of the metrics calls it. Thus it stays as it is.
 */
export function changedMeter(meter: Meter, change: (measure: Measure, facts: InstrumentFacts) => Measure): Meter {
  const through = (measure: Measure, kind: InstrumentFacts["kind"], name: string, options: MetricOptions | undefined) => {
    const changed = change(measure, { kind, name, unit: options?.unit ?? "" });
    return (value: number, attributes?: Attributes, from?: Context): void => changed(value, attributes, from ?? context.active());
  };
  return {
    createCounter(name, options) {
      const made = meter.createCounter(name, options);
      return { add: through((...args) => made.add(...args), "counter", name, options) };
    },
    createUpDownCounter(name, options) {
      const made = meter.createUpDownCounter(name, options);
      return { add: through((...args) => made.add(...args), "updowncounter", name, options) };
    },
    createGauge(name, options) {
      const made = meter.createGauge(name, options);
      return { record: through((...args) => made.record(...args), "gauge", name, options) };
    },
    createHistogram(name, options) {
      const made = meter.createHistogram(name, options);
      return { record: through((...args) => made.record(...args), "histogram", name, options) };
    },
    createObservableGauge: (name, options) => meter.createObservableGauge(name, options),
    createObservableCounter: (name, options) => meter.createObservableCounter(name, options),
    createObservableUpDownCounter: (name, options) => meter.createObservableUpDownCounter(name, options),
    addBatchObservableCallback: (callback, observables) => meter.addBatchObservableCallback(callback, observables),
    removeBatchObservableCallback: (callback, observables) => meter.removeBatchObservableCallback(callback, observables),
  };
}

const nodeTracer = (id: string, tracer: Tracer): Tracer => {
  const withNode = (options: SpanOptions | undefined): SpanOptions => ({ ...options, attributes: { ...options?.attributes, [ATTR_NODE_ID]: id } });
  return {
    startSpan: (name, options, from) => tracer.startSpan(name, withNode(options), nodeContext(id, from)),
    // The function is the last argument. The options and the context before it are optional.
    startActiveSpan(name: string, ...rest: unknown[]) {
      const run = rest.pop() as (span: Span) => unknown;
      const [options, from] = rest as [SpanOptions?, Context?];
      return tracer.startActiveSpan(name, withNode(options), nodeContext(id, from), run);
    },
  };
};

/** This function gives the tracer and the meter of a component, bound to its node. */
export function nodeTelemetry(id: string, { tracer, meter }: ComponentTelemetry): ComponentTelemetry {
  return {
    ...(tracer === undefined ? {} : { tracer: nodeTracer(id, tracer) }),
    ...(meter === undefined ? {} : { meter: changedMeter(meter, (measure) => (value, attributes, from) => measure(value, attributes, nodeContext(id, from))) }),
  };
}

/** This function gives the logger of a component. Each record has the id of the node as an attribute. */
export function nodeLogger(id: string, logger: ComponentLogger): ComponentLogger {
  return { warn: (message, attributes) => context.with(nodeContext(id), () => logger.warn(message, { ...attributes, [ATTR_NODE_ID]: id })) };
}
