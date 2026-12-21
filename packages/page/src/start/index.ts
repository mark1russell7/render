// @mark1russell7/render-page/start: the fast start of a page. `startPage` starts the first read of each binding, and it
// loads the runtime at the same time. Then it mounts the page with `mountPage`. With only `mountPage`, the reads wait
// for the code of the runtime. This entry is small, so a host puts it in its first script.

import { reportError } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE } from "@mark1russell7/otel-ts/semconv";
import { err, type Result } from "@mark1russell7/optional";
import { context, SpanStatusCode, trace } from "@opentelemetry/api";
import type { MountPageOptions, MountedPage, PageMountProblem } from "../runtime/page.ts";
import { RUNTIME_SCOPE } from "../runtime/telemetry.ts";
import { earlyReads } from "./early-reads.ts";
import { ATTR_EARLY_READ_OUTCOME, EARLY_READ_SPAN, START_SPAN, startInstruments } from "./telemetry.ts";

export type { MountPageOptions, MountedPage, PageMountProblem, PageMountProblemKind, RuntimeProblem } from "../runtime/page.ts";
export type { EarlyReadOutcome } from "./early-reads.ts";
export { ATTR_EARLY_READ_OUTCOME, EARLY_READ_SPAN, START_METRICS, START_SPAN } from "./telemetry.ts";

/** The part of the entry `/runtime` that the start uses. */
export type PageRuntime = { readonly mountPage: (container: Element, page: unknown, options: MountPageOptions) => Result<MountedPage, PageMountProblem> };

/** The options of the start of a page: the options of `mountPage`, and the load of the runtime. */
export interface StartPageOptions extends MountPageOptions {
  /**
   * This function loads the runtime. The default imports the entry `/runtime` of this package, and a bundler makes a
   * file of its own from it. Put a `modulepreload` link of that file in the head of the page.
   */
  readonly loadRuntime?: () => Promise<PageRuntime>;
}

const seconds = (start: number): number => (performance.now() - start) / 1000;

/**
 * This function starts a page: it draws the page at the end of a container, as `mountPage` does, and it takes the same
 * options. The order of its steps:
 *
 * 1. It starts the first read of each binding whose input the page document gives. The read rule applies to each call.
 * 2. It loads the runtime at the same time.
 * 3. It mounts the page. The page state takes the answers of the early reads, so no read runs two times.
 *
 * A page that `mountPage` refuses gives the same problem, and its early reads get the abort. A runtime that does not
 * load gives a problem of the kind `runtime`. The promise rejects only when a function of the host throws in the mount.
 */
export async function startPage(container: Element, page: unknown, options: StartPageOptions): Promise<Result<MountedPage, PageMountProblem>> {
  const { loadRuntime = () => import("../runtime/index.ts"), ...mount } = options;
  const instruments = startInstruments();
  const span = instruments.tracer.startSpan(START_SPAN);
  const within = trace.setSpan(context.active(), span);
  const reads = earlyReads(page, {
    procedures: options.procedures,
    call: options.call,
    ...(options.link === undefined ? {} : { link: options.link }),
    run: (_binding, call) => {
      const read = instruments.tracer.startSpan(EARLY_READ_SPAN, {}, within);
      const answer = new Promise((resolve) => resolve(context.with(trace.setSpan(within, read), call)));
      // The page state reports the failure of a read that it takes. Here, only the span shows it.
      answer.then(
        () => read.end(),
        () => read.setStatus({ code: SpanStatusCode.ERROR }).end(),
      );
      return answer;
    },
    onEnd: (outcome) => instruments.reads.add(1, { [ATTR_EARLY_READ_OUTCOME]: outcome }, within),
  });
  const began = performance.now();
  try {
    let runtime: PageRuntime;
    try {
      runtime = await context.with(within, loadRuntime);
      instruments.runtimeDuration.record(seconds(began), {}, within);
    } catch (cause) {
      const error = new Error("the runtime of the page did not load", { cause });
      instruments.runtimeDuration.record(seconds(began), { [ATTR_ERROR_TYPE]: "runtime" }, within);
      const record = reportError(error, { logger: RUNTIME_SCOPE, from: within, markSpan: true, attributes: { [ATTR_ERROR_TYPE]: "runtime" } });
      return err({ kind: "runtime", words: error.message, record });
    }
    return context.with(within, () => runtime.mountPage(container, page, { ...mount, call: reads.call }));
  } finally {
    // The page state makes its first calls in the mount, so an early read that is still here had a wrong guess.
    reads.drop();
    span.end();
  }
}
