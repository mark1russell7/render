// The typed copy of the example of the README under "The telemetry of a block". `pnpm typecheck` compiles it, and
// `src/runtime/readme.test.ts` holds the README equal to it. It does not run.

import { logs, metrics, trace } from "@opentelemetry/api";
import { LoggerProvider, type LogRecordProcessor } from "@opentelemetry/sdk-logs";
import { MeterProvider, type MetricReader } from "@opentelemetry/sdk-metrics";
import { TracerProvider, type SpanProcessor } from "@opentelemetry/sdk-trace";
import type { MountPageOptions } from "../../src/runtime/index.ts";

declare const container: HTMLElement;
declare const button: HTMLButtonElement;
declare const page: unknown;
declare const options: MountPageOptions;
declare const exportSpans: SpanProcessor;
declare const exportLogs: LogRecordProcessor;
declare const exportMetrics: MetricReader;

// readme: start
import { mountPage } from "@mark1russell7/render-page/runtime";
import { nodeRing, nodeSignals } from "@mark1russell7/render-page/inspect";

const signals = nodeSignals(); // the last records of each block
trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [exportSpans, signals.spanProcessor] }));
logs.setGlobalLoggerProvider(new LoggerProvider({ processors: [exportLogs, signals.logProcessor] }));
metrics.setGlobalMeterProvider(signals.meterProvider(new MeterProvider({ readers: [exportMetrics] })));

const mounted = mountPage(container, page, options); // after the providers
if (mounted.tag === "ok") {
  const ring = nodeRing({ page: mounted.value, signals }); // a right-click on a block opens the ring
  button.addEventListener("click", () => ring.inspect("latency")); // the same panel with no ring
}
// readme: end
