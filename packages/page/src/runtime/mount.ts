// The mount of the blocks of a page, by the mount contract. A page has one mounter. The mounter makes the shadow root of
// each block, and it gives the root to the module. A theme change is one update of each block, with no new mount. A block
// that fails shows the fallback in its root, so one bad module leaves no empty space in a page.

import type { ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE } from "@mark1russell7/otel-ts/semconv";
import { isRecord } from "@mark1russell7/optional/read";
import { context, SpanStatusCode, trace, type Attributes, type Context, type Span } from "@opentelemetry/api";
import type { DrawPlan } from "../plan.ts";
import type { ModuleRef } from "./address.ts";
import type { ComponentMount } from "./component.ts";
import type { Mount, Mounted, Theme, ViewInput } from "./contract.ts";
import type { LoadProblem, LoadProblemKind, ModuleLoader } from "./loader.ts";
import { ATTR_BLOCK_FALLBACK, ATTR_BLOCK_VIEW, ATTR_MOUNT_CANCELLED, ATTR_UPDATE_REASON, blockAttributes, blockInstruments, MOUNT_SPAN, reportBlockProblem, UPDATE_SPAN, type BlockPart, type UpdateReason } from "./block-telemetry.ts";
import { blockFallback, FALLBACK_ATTRIBUTE, missingWords, type Fallback, type TableHandle, type TableView } from "./fallback.ts";
import type { LivePriority, LiveRegion } from "./live.ts";
import { nodeContext, nodeId } from "./node-context.ts";
import { paintTheme, sameTheme } from "./theme.ts";

/** The attribute of the host element of a block. Its value is the key of the block. */
export const BLOCK_ATTRIBUTE = "data-page-block";

/**
 * The kind of a problem of a block:
 *
 * - the kinds of a load problem: the module of the block did not load. The block shows its fallback.
 * - `mount`: the function of the module threw, or it gave no `update` or no `unmount`. The block shows its fallback, and
 *   the next plan tries again.
 * - `update`: the update threw. The runtime stops the component. Then the block is as after a problem of the mount.
 * - `module`: an update gave a plan with another module. Unmount the block and mount the new plan.
 * - `unmount`: the unmount threw. The runtime removed the component from the page.
 *
 * The table view of a fallback gives the same kinds. Its problem has the module of the table view.
 */
export type BlockProblemKind = LoadProblemKind | "mount" | "update" | "module" | "unmount";

/** A problem of one block, as data. */
export interface BlockProblem extends Omit<LoadProblem, "kind"> {
  readonly kind: BlockProblemKind;
  /** The key of the block. */
  readonly block: string;
}

/**
 * This function gives the mount of a block from the function of its module and its plan. The runtime cannot see which of
 * the two contracts a function has, so the function has the types of both. The host decides by the plan:
 * `(mount, { view }) => (view.startsWith("chart.") ? mountPlan(mount, { css }) : mount)`.
 */
export type AdaptMount = (mount: Mount & ComponentMount, plan: BlockPart) => Mount;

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
  /**
   * The table view for a block that fails. With no table view, such a block shows only the words of its fallback. A host
   * takes it from the record of its catalog: `{ view: record.id, module: record.module, version: record.version }`.
   */
  readonly table?: TableView;
  /**
   * The adapter of the modules that do not have the type `Mount`, for example the catalog components of `mountPlan`. It
   * also gets the module of the table view. The default takes each module as a `Mount`.
   */
  readonly adapt?: AdaptMount;
  /** The document of the page. The default is the global document. */
  readonly document?: Document;
  /** The polite live region of the page (`liveRegion`). The `announce` function of each block gives words to it. */
  readonly live?: Pick<LiveRegion, "announce">;
  /**
   * The id of the page, the first part of the id of each node (`page.node.id`). Give two pages of one document two ids.
   * The default is `page`.
   */
  readonly id?: string;
}

/** The handle of one block. */
export interface BlockHandle {
  /** The host element of the block. It has the shadow root. */
  readonly element: HTMLElement;
  /**
   * The end of the mount: true when the module drew the block. It is false after a problem, when the block shows its
   * fallback, and after an unmount that came before the end of the load. The promise does not reject for a problem.
   */
  readonly ready: Promise<boolean>;
  /**
   * This function draws a new plan of the same module. Before the end of the load, the plan replaces the first one. In a
   * block that failed, the plan mounts the component again. When the module did not load, it gives the fallback new data.
   */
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

const sameModule = (a: ModuleRef, b: ModuleRef): boolean => a.version === b.version && a.module.href === b.module.href && a.module.export === b.module.export;

const seconds = (start: number): number => (performance.now() - start) / 1000;

/** The place of a component: the attribute of its host element, its context, and the table view for a failure. */
interface PartPlace {
  readonly attribute: string;
  readonly from: Context;
  readonly table?: TableView;
}

/** The handle of a component: a block, or the table view in a block that failed. */
interface PartHandle extends Omit<BlockHandle, "update"> {
  update(part: BlockPart): void;
}

/** One start of the mount function, with its span. */
interface MountTry {
  readonly span: Span;
  readonly within: Context;
  /** This function ends the span of a mount that the host cancelled. */
  readonly cancel: () => void;
  /** This function ends the span and records the duration. The kind is the problem of a mount that failed. */
  readonly end: (kind?: BlockProblemKind) => void;
}

/** The default adapter: each module has the type `Mount`. */
const asMount: AdaptMount = (mount) => mount;

/** This function makes the mounter of one page. Make it after the start of the telemetry of the page. */
export function blockMounter(options: MounterOptions): BlockMounter {
  const { loader, onEvent, onProblem, adapt = asMount } = options;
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

  const mountPart = (container: Element | ShadowRoot, first: BlockPart, place: PartPlace): PartHandle => {
    const { block } = first;
    // The table view of a block that failed is in the same node as the block.
    const node = nodeId(options.id ?? "page", block);
    /** This function runs a part of the block in the context of its node, also when another block started that part. */
    const inNode = <T>(run: () => T): T => context.with(nodeContext(node), run);
    const element = document.createElement("div");
    element.setAttribute(place.attribute, block);
    const root = element.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [themeSheet];
    container.append(element);

    const isTable = place.attribute === FALLBACK_ATTRIBUTE;
    const name = isTable ? `the table view of the block ${block}` : `the block ${block}`;
    const inFallback: Attributes = isTable ? { [ATTR_BLOCK_FALLBACK]: true } : {};
    const spanAttributes = { ...blockAttributes(node, first), ...inFallback };
    const metricAttributes = { [ATTR_BLOCK_VIEW]: first.view, ...inFallback };

    let plan = first;
    let closed = false;
    // True until the first draw or the first fallback: the root has only the style of the theme.
    let fresh = true;
    let state: "loading" | "drawing" | "drawn" | "failed" = "loading";
    // The function of the module, after its load.
    let run: Mount | undefined;
    let mounted: Mounted | undefined;
    // The last start of the mount function. Its `emit` and its `addStyle` work only while the component lives.
    let turn = { live: false };
    let fallback: Fallback | undefined;
    // The plan and the theme of the last draw. The same two values need no new draw.
    let drawn: { readonly plan: BlockPart; readonly theme: Theme } | undefined;

    const problem = (kind: BlockProblemKind, words: string, record: ErrorRecord): void => onProblem({ kind, block, module: first.module, version: first.version, words, record });
    const reportFailure = (kind: Exclude<BlockProblemKind, LoadProblemKind>, words: string, within: Context, cause?: unknown): ErrorRecord =>
      reportBlockProblem(instruments, kind, new Error(words, cause === undefined ? {} : { cause }), node, first, within);

    const facts = (): ViewInput => {
      drawn = { plan, theme };
      return { props: plan.props, ...(plan.data === undefined ? {} : { data: plan.data }), theme };
    };

    const addStyle = (css: string): void => {
      const sheet = styleOf(css);
      if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    };

    /** This function empties the root before each draw. A new root is empty, so it needs no work in the load of a page. */
    const clear = (): void => {
      if (fresh) {
        fresh = false;
        return;
      }
      root.replaceChildren();
      root.adoptedStyleSheets = [themeSheet];
    };

    const stop = (made: Mounted): void => {
      try {
        inNode(() => made.unmount());
      } catch (error) {
        const words = `the unmount of ${name} failed`;
        problem("unmount", words, reportFailure("unmount", words, nodeContext(node), error));
      }
    };

    const close = (): void => {
      closed = true;
      redraws.delete(redrawTheme);
      element.remove();
      fallback?.remove();
    };

    /** This function stops the component, and it shows the fallback in the place of the component. */
    const fail = (kind: BlockProblemKind, words: string, record: ErrorRecord, within: Context): void => {
      const made = mounted;
      mounted = undefined;
      state = "drawing";
      turn.live = false;
      redraws.delete(redrawTheme);
      if (made !== undefined) stop(made);
      if (!closed) {
        clear();
        const { table } = place;
        fallback ??= blockFallback({ document, root, addStyle, ...(table === undefined || sameModule(first, table) ? {} : { mountTable: (data) => mountTable(root, first, table, data, within) }) });
        fallback.show(missingWords(first.view, words, record), plan.data);
        state = "failed";
      }
      problem(kind, words, record);
    };

    const redraw = (reason: UpdateReason): void => {
      if (closed || mounted === undefined || (drawn?.plan === plan && drawn.theme === theme)) return;
      const made = mounted;
      const why = { [ATTR_UPDATE_REASON]: reason };
      // The context is a value here, because a page can have no context manager.
      const from = nodeContext(node);
      const span = instruments.tracer.startSpan(UPDATE_SPAN, { attributes: { ...spanAttributes, ...why } }, from);
      const within = trace.setSpan(from, span);
      const start = performance.now();
      let failed: Attributes = {};
      try {
        context.with(within, () => made.update(facts()));
      } catch (error) {
        failed = { [ATTR_ERROR_TYPE]: "update" };
        const words = `the update of ${name} failed`;
        const record = reportFailure("update", words, within, error);
        // An event of the update can make the host unmount the block, or give it a plan that failed already.
        if (mounted === made) fail("update", words, record, within);
        else problem("update", words, record);
      } finally {
        instruments.updateDuration.record(seconds(start), { ...metricAttributes, ...why, ...failed }, within);
        span.setAttributes(failed);
        span.end();
      }
    };
    const redrawTheme = (): void => redraw("theme");

    /** This function starts the span of one mount. */
    const beginMount = (caller: Context): MountTry => {
      const from = nodeContext(node, caller);
      const span = instruments.tracer.startSpan(MOUNT_SPAN, { attributes: spanAttributes }, from);
      const within = trace.setSpan(from, span);
      const began = performance.now();
      return {
        span,
        within,
        cancel() {
          span.setAttribute(ATTR_MOUNT_CANCELLED, true);
          span.end();
        },
        end(kind) {
          const failed: Attributes = kind === undefined ? {} : { [ATTR_ERROR_TYPE]: kind };
          instruments.mountDuration.record(seconds(began), { ...metricAttributes, ...failed }, within);
          span.setAttributes(failed);
          span.end();
        },
      };
    };

    /** This function starts the mount function of the module in the empty root. */
    const draw = (start: Mount, { within, cancel, end }: MountTry): void => {
      state = "drawing";
      fallback?.hide();
      clear();
      const now = { live: true };
      turn = now;
      const input = {
        node,
        emit: (event: string, payload?: unknown): void => {
          if (!closed && now.live) inNode(() => onEvent(block, event, payload));
        },
        addStyle: (css: string): void => {
          if (now.live) addStyle(css);
        },
        announce: (words: string, priority?: LivePriority): void => {
          if (!closed && now.live) inNode(() => options.live?.announce(words, priority));
        },
      };
      const failMount = (words: string, cause?: unknown): void => {
        fail("mount", words, reportFailure("mount", words, within, cause), within);
        end("mount");
      };
      let made: unknown;
      try {
        made = context.with(within, () => start(root, { ...facts(), ...input }));
      } catch (error) {
        failMount(`the mount of ${name} failed`, error);
        return;
      }
      if (!isMounted(made)) {
        failMount(`the mount of ${name} gave no update function or no unmount function`);
        return;
      }
      // An event of the mount can make the host unmount the block before the mount function returns.
      if (closed) {
        stop(made);
        cancel();
        return;
      }
      mounted = made;
      state = "drawn";
      redraws.add(redrawTheme);
      fallback?.remove();
      fallback = undefined;
      end();
      // An event of the mount can make the host set a new plan or a new theme before the mount function returns.
      redraw(drawn?.plan === plan ? "theme" : "plan");
    };

    const start = async (): Promise<boolean> => {
      const loading = beginMount(place.from);
      const got = await context.with(loading.within, () => loader.load(first));
      if (closed) {
        loading.cancel();
        return false;
      }
      if (got.tag === "err") {
        // The loader made the error record. The span of the mount gets the state only, so one problem has one record.
        const { kind, words, record } = got.error;
        loading.span.setStatus({ code: SpanStatusCode.ERROR, message: words });
        loading.end(kind);
        fail(kind, words, record, loading.within);
      } else {
        const mount = got.value.mount as Mount & ComponentMount;
        // The adapter runs in the mount, so an adapter that throws is a problem of the block.
        run = (into, input) => adapt(mount, first)(into, input);
        draw(run, loading);
      }
      const drew = state === "drawn";
      await fallback?.ready;
      return drew;
    };

    const ready = start();
    return {
      element,
      ready,
      update(next) {
        if (closed) return;
        if (!sameModule(first, next)) {
          const words = `the new plan of the block ${block} has another module: unmount the block and mount the plan`;
          problem("module", words, reportFailure("module", words, nodeContext(node)));
          return;
        }
        plan = next;
        if (state === "drawn") redraw("plan");
        else if (state === "failed" && run === undefined) fallback?.update(plan.data);
        else if (state === "failed" && run !== undefined && drawn?.plan !== plan) draw(run, beginMount(context.active()));
      },
      unmount() {
        if (closed) return;
        const made = mounted;
        mounted = undefined;
        close();
        if (made !== undefined) stop(made);
      },
    };
  };

  const mountTable = (root: ShadowRoot, { block }: BlockPart, table: TableView, data: unknown, from: Context): TableHandle => {
    const partOf = (rows: unknown): BlockPart => ({ block, view: table.view, module: table.module, version: table.version, props: table.props ?? {}, data: rows });
    const handle = mountPart(root, partOf(data), { attribute: FALLBACK_ATTRIBUTE, from });
    let last = data;
    return {
      ...handle,
      update(next) {
        if (next === last) return;
        last = next;
        handle.update(partOf(next));
      },
    };
  };

  return {
    mount: (container, plan) => mountPart(container, plan, { attribute: BLOCK_ATTRIBUTE, from: context.active(), ...(options.table === undefined ? {} : { table: options.table }) }),
    setTheme(next) {
      if (sameTheme(theme, next)) return;
      theme = next;
      paintTheme(themeSheet, theme);
      for (const redraw of redraws) redraw();
    },
  };
}
