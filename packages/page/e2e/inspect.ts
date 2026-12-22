// The host of the inspector tests: a page of two catalog charts, whose signals go to the store by node. The host has
// the SDK of each signal, with no context manager, as most pages have it.

import type { Catalog } from "@mark1russell7/splay/catalog";
import { logs, metrics, trace } from "@opentelemetry/api";
import { LoggerProvider } from "@opentelemetry/sdk-logs";
import { MeterProvider } from "@opentelemetry/sdk-metrics";
import { TracerProvider } from "@opentelemetry/sdk-trace";
import { nodeRing, nodeSignals, type NodeRing } from "../src/inspect/index.ts";
import { mountPage, mountPlan, readTheme, type MountedPage } from "../src/runtime/index.ts";
import { chartsValue } from "../test/charts-page.ts";
import { BARS_RECORD, CHARTS_CSS, CHIPS_RECORD } from "../test/charts.ts";

/** The parts of the page that a test uses. */
export interface InspectFixture {
  readonly page: MountedPage;
  readonly ring: NodeRing;
}

declare global {
  interface Window {
    inspectFixture?: InspectFixture;
  }
}

const signals = nodeSignals();
trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [signals.spanProcessor] }));
logs.setGlobalLoggerProvider(new LoggerProvider({ processors: [signals.logProcessor] }));
metrics.setGlobalMeterProvider(signals.meterProvider(new MeterProvider()));

const theme = readTheme(document.documentElement);
if (theme.tag === "err") throw new Error(theme.error.join(", "));
const made = mountPage(document.querySelector("main") as HTMLElement, chartsValue(), {
  catalog: [BARS_RECORD, CHIPS_RECORD] as unknown as Catalog,
  procedures: () => undefined,
  call: () => Promise.reject(new Error("the page has no call")),
  adapt: (mount) => mountPlan(mount, { css: CHARTS_CSS }),
  theme: theme.value,
});
if (made.tag === "err") throw new Error(made.error.words);
await Promise.all([made.value.ready, made.value.state.settled()]);
window.inspectFixture = { page: made.value, ring: nodeRing({ page: made.value, signals }) };
