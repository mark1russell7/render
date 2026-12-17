// The mount of the blocks of a page, by the mount contract. A page has one mounter. The mounter makes the shadow root of
// each block, and it gives the root to the module. A theme change is one update of each block, with no new mount.

import type { ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE } from "@mark1russell7/otel-ts/semconv";
import { isRecord } from "@mark1russell7/optional/read";
import { context, SpanStatusCode, trace, type Attributes, type Context, type Span } from "@opentelemetry/api";
import type { DrawPlan } from "../plan.ts";
import type { Mount, MountInput, Mounted, Theme, ViewInput } from "./contract.ts";
import type { LoadProblem, LoadProblemKind, ModuleLoader } from "./loader.ts";
import { ATTR_BLOCK_VIEW, ATTR_MOUNT_CANCELLED, ATTR_UPDATE_REASON, blockAttributes, blockInstruments, MOUNT_SPAN, reportBlockProblem, UPDATE_SPAN, type UpdateReason } from "./block-telemetry.ts";
import { paintTheme, sameTheme } from "./theme.ts";

/** The attribute of the host element of a block. Its value is the key of the block. */
export const BLOCK_ATTRIBUTE = "data-page-block";

/**
 * The kind of a problem of a block:
 *
 * - the kinds of a load problem: the module of the block did not load.
 * - `mount`: the function of the module threw, or it gave no `update` or no `unmount`.
 * - `update`: the update threw. The block stays, and the next plan or theme tries again.
 * - `module`: an update gave a plan with another module. Unmount the block and mount the new plan.
 * - `unmount`: the unmount threw. The runtime removed the block from the page.
 */
export type BlockProblemKind = LoadProblemKind | "mount" | "update" | "module" | "unmount";

/** A problem of one block, as data. */
export interface BlockProblem extends Omit<LoadProblem, "kind"> {
  readonly kind: BlockProblemKind;
  /** The key of the block. */
  readonly block: string;
}

/** The options of a mounter. */
export interface MounterOptions {
  /** The loader of the page. */
  readonly loader: ModuleLoader;
  /** The theme of the page at the start. */
  readonly theme: Theme;
  /** This function gets each event of a block. The host starts the actions of the page for that event. */
  readonly onEvent: (block: string, event: string, payload: unknown) => void;
  /** This function gets each problem of a block, with its error record. The runtime writes nothing on the console. */
  readonly onProblem: (problem: BlockProblem) => void;
  /** The document of the page. The default is the global document. */
  readonly document?: Document;
}

/** The handle of one block. */
export interface BlockHandle {
  /** The host element of the block. It has the shadow root. */
  readonly element: HTMLElement;
  /**
   * The end of the mount: true when the module drew the block. It is false after a problem, and after an unmount that
   * came before the end of the load. The promise does not reject for a problem.
   */
  readonly ready: Promise<boolean>;
  /** This function draws a new plan of the same module. Before the end of the load, the plan replaces the first one. */
  update(plan: DrawPlan): void;
  /** This function stops the component and removes the host element. A second call does nothing. */
  unmount(): void;
}

/** The mounter of the blocks of one page. */
export interface BlockMounter {
  /** This function adds the host element of a block at the end of a container, and it mounts the module of the plan. */
  mount(container: Element, plan: DrawPlan): BlockHandle;
  /**
   * This function sets the theme of the page. Each mounted block gets one update, and no block mounts again. A theme
   * with the same values changes nothing.
   */
  setTheme(theme: Theme): void;
}

/** This function tells if the result of a mount function has the two functions of the contract. */
const isMounted = (value: unknown): value is Mounted => isRecord(value) && typeof value["update"] === "function" && typeof value["unmount"] === "function";

const sameModule = (a: DrawPlan, b: DrawPlan): boolean => a.version === b.version && a.module.href === b.module.href && a.module.export === b.module.export;

const seconds = (start: number): number => (performance.now() - start) / 1000;

/** This function makes the mounter of one page. Make it after the start of the telemetry of the page. */
export function blockMounter(options: MounterOptions): BlockMounter {
  const { loader, onEvent, onProblem } = options;
  const document = options.document ?? globalThis.document;
  const view = document.defaultView;
  if (view === null) throw new TypeError("the document of the page has no window");
  const instruments = blockInstruments();
  const themeSheet = new view.CSSStyleSheet();
  const styles = new Map<string, CSSStyleSheet>();
  const redraws = new Set<() => void>();
  let theme = options.theme;
  paintTheme(themeSheet, theme);

  const styleOf = (css: string): CSSStyleSheet => {
    let sheet = styles.get(css);
    if (sheet === undefined) {
      sheet = new view.CSSStyleSheet();
      sheet.replaceSync(css);
      styles.set(css, sheet);
    }
    return sheet;
  };

  const mount = (container: Element, first: DrawPlan): BlockHandle => {
    const from = context.active();
    const { block } = first;
    const element = document.createElement("div");
    element.setAttribute(BLOCK_ATTRIBUTE, block);
    const root = element.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [themeSheet];
    container.append(element);

    let plan = first;
    let closed = false;
    let mounted: Mounted | undefined;
    // The plan and the theme of the last draw. The same two values need no new draw.
    let drawn: { readonly plan: DrawPlan; readonly theme: Theme } | undefined;

    const problem = (kind: BlockProblemKind, words: string, record: ErrorRecord): void => onProblem({ kind, block, module: first.module, version: first.version, words, record });
    const report = (kind: Exclude<BlockProblemKind, LoadProblemKind>, words: string, within: Context, cause?: unknown): void =>
      problem(kind, words, reportBlockProblem(instruments, kind, new Error(words, cause === undefined ? {} : { cause }), first, within));

    const facts = (): ViewInput => {
      drawn = { plan, theme };
      return { props: plan.props, ...(plan.data === undefined ? {} : { data: plan.data }), theme };
    };

    const addStyle: MountInput["addStyle"] = (css) => {
      const sheet = styleOf(css);
      if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    };

    const stop = (made: Mounted): void => {
      try {
        made.unmount();
      } catch (error) {
        report("unmount", `the unmount of the block ${block} failed`, context.active(), error);
      }
    };

    const close = (): void => {
      closed = true;
      redraws.delete(redrawTheme);
    };

    const redraw = (reason: UpdateReason): void => {
      if (closed || mounted === undefined || (drawn?.plan === plan && drawn.theme === theme)) return;
      const made = mounted;
      const why = { [ATTR_UPDATE_REASON]: reason };
      const span = instruments.tracer.startSpan(UPDATE_SPAN, { attributes: { ...blockAttributes(first), ...why } });
      // The context is a value here, because a page can have no context manager.
      const within = trace.setSpan(context.active(), span);
      const start = performance.now();
      let failed: Attributes = {};
      try {
        context.with(within, () => made.update(facts()));
      } catch (error) {
        failed = { [ATTR_ERROR_TYPE]: "update" };
        report("update", `the update of the block ${block} failed`, within, error);
      } finally {
        instruments.updateDuration.record(seconds(start), { [ATTR_BLOCK_VIEW]: first.view, ...why, ...failed }, within);
        span.setAttributes(failed);
        span.end();
      }
    };
    const redrawTheme = (): void => {
      mounted?.unmount();
      root.replaceChildren();
      void loader.load(first).then((got) => got.tag === "ok" && draw(got.value.mount as Mount, context.active()));
    };

    /** This function starts the mount function of the module, and it tells how the mount ended. */
    const draw = (run: Mount, within: Context): "drawn" | "failed" | "cancelled" => {
      const emit: MountInput["emit"] = (event, payload) => {
        if (!closed) onEvent(block, event, payload);
      };
      const fail = (words: string, cause?: unknown): "failed" => {
        close();
        report("mount", words, within, cause);
        return "failed";
      };
      let made: unknown;
      try {
        made = context.with(within, () => run(root, { ...facts(), emit, addStyle }));
      } catch (error) {
        return fail(`the mount of the block ${block} failed`, error);
      }
      if (!isMounted(made)) return fail(`the mount of the block ${block} gave no update function or no unmount function`);
      // An event of the mount can make the host unmount the block before the mount function returns.
      if (closed) {
        stop(made);
        return "cancelled";
      }
      mounted = made;
      redraws.add(redrawTheme);
      return "drawn";
    };

    const start = async (span: Span): Promise<boolean> => {
      const within = trace.setSpan(from, span);
      const began = performance.now();
      const cancelled = (): boolean => {
        span.setAttribute(ATTR_MOUNT_CANCELLED, true);
        span.end();
        return false;
      };
      const end = (kind?: BlockProblemKind): void => {
        const failed: Attributes = kind === undefined ? {} : { [ATTR_ERROR_TYPE]: kind };
        instruments.mountDuration.record(seconds(began), { [ATTR_BLOCK_VIEW]: first.view, ...failed }, within);
        span.setAttributes(failed);
        span.end();
      };
      const got = await context.with(within, () => loader.load(first));
      if (closed) return cancelled();
      if (got.tag === "err") {
        // The loader made the error record. The span of the mount gets the state only, so one problem has one record.
        const { kind, words, record } = got.error;
        span.setStatus({ code: SpanStatusCode.ERROR, message: words });
        end(kind);
        close();
        problem(kind, words, record);
        return false;
      }
      const drew = draw(got.value.mount as Mount, within);
      if (drew === "cancelled") return cancelled();
      end(drew === "failed" ? "mount" : undefined);
      // An event of the mount can make the host set a new plan or a new theme before the mount function returns.
      redraw(drawn?.plan === plan ? "theme" : "plan");
      return drew === "drawn";
    };

    const ready = start(instruments.tracer.startSpan(MOUNT_SPAN, { attributes: blockAttributes(first) }, from));
    return {
      element,
      ready,
      update(next) {
        if (closed) return;
        if (!sameModule(first, next)) {
          report("module", `the new plan of the block ${block} has another module: unmount the block and mount the plan`, context.active());
          return;
        }
        plan = next;
        redraw("plan");
      },
      unmount() {
        if (closed) return;
        close();
        if (mounted !== undefined) stop(mounted);
      },
    };
  };

  return {
    mount,
    setTheme(next) {
      if (sameTheme(theme, next)) return;
      theme = next;
      paintTheme(themeSheet, theme);
      for (const redraw of redraws) redraw();
    },
  };
}
