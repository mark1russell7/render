// A host of the inspector tests: a page with two chart components of a catalog, whose signals go to a store by node.

import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import type { Catalog } from "@mark1russell7/splay/catalog";
import { context, metrics } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { nodeSignals, type NodeSignals } from "../src/inspect/signals.ts";
import type { ComponentTelemetry } from "../src/runtime/component.ts";
import { mountPage, mountPlan, type MountedPage } from "../src/runtime/index.ts";
import { chartsValue, DRAWS } from "./charts-page.ts";
import { BARS_RECORD, CHIPS_RECORD, mountBars, mountChips } from "./charts.ts";
import { FakeDocument } from "./dom.ts";
import { LIGHT } from "./themes.ts";

/** A page of the host, with its document, its store and its capture. */
export interface InspectHost {
  readonly document: FakeDocument;
  readonly page: MountedPage;
  readonly signals: NodeSignals;
  readonly capture: OwnSdkTelemetryCapture;
  /** The telemetry that the bar chart got. A test uses it as a component does after its mount. */
  readonly chart: () => ComponentTelemetry;
  readonly stop: () => Promise<void>;
}

/** This function starts the telemetry of a host, and then its page. */
export async function inspectHost({ managed = true }: { readonly managed?: boolean } = {}): Promise<InspectHost> {
  if (managed) context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  const signals = nodeSignals();
  const capture = captureTelemetry({ spanProcessors: [signals.spanProcessor], logProcessors: [signals.logProcessor] });
  const unregister = capture.register();
  metrics.disable();
  metrics.setGlobalMeterProvider(signals.meterProvider(capture.meterProvider));
  const document = new FakeDocument();
  let chart: ComponentTelemetry = {};
  const bars: typeof mountBars = (element, input) => {
    chart = input.telemetry as ComponentTelemetry;
    chart.meter?.createCounter(DRAWS).add(1);
    return mountBars(element, input);
  };
  const made = mountPage(document.body as unknown as Element, chartsValue(), {
    catalog: [BARS_RECORD, CHIPS_RECORD] as unknown as Catalog,
    procedures: () => undefined,
    call: () => Promise.reject(new Error("the page has no call")),
    adapt: (mount) => mountPlan(mount),
    theme: LIGHT,
    modules: { load: () => Promise.resolve({ mountBars: bars, mountChips }) },
  });
  if (made.tag === "err") throw new Error(made.error.words);
  await made.value.ready;
  await made.value.state.settled();
  return {
    document,
    page: made.value,
    signals,
    capture,
    chart: () => chart,
    async stop() {
      made.value.unmount();
      unregister();
      context.disable();
      await capture.shutdown();
    },
  };
}
