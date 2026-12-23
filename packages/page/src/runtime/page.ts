// The mount of a page: one function draws a page document and keeps it current. It joins the parts of the runtime. The
// page state gives the facts, `planPage` gives the plan of each block, and the loader, the mounter and the layout draw
// them. A change of the state draws only the blocks that depend on it. The host gives its catalog and its procedures.

import type { Json } from "@mark1russell7/coeval";
import type { ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE } from "@mark1russell7/otel-ts/semconv";
import { err, ok, type Result } from "@mark1russell7/optional";
import { resolveMajor, type Catalog } from "@mark1russell7/splay/catalog";
import { context, trace, type Attributes } from "@opentelemetry/api";
import { readValue } from "../check.ts";
import type { Block, PageProblem, PageValue } from "../format.ts";
import { linkState, planBlock, planPage, type BlockPlan, type DrawPlan, type MissingPlan } from "../plan.ts";
import { problemText } from "../problem.ts";
import type { Theme } from "./contract.ts";
import { blockFrame, type BlockFrame } from "./frame.ts";
import { pageLayout, type LayoutOptions, type PageLayout } from "./layout.ts";
import { liveRegion, type LiveRegionOptions } from "./live.ts";
import { moduleLoader, type LoaderOptions } from "./loader.ts";
import { blockMounter, type AdaptMount, type BlockProblem } from "./mount.ts";
import { nodeContext, nodeId } from "./node-context.ts";
import { ATTR_PAGE_BLOCKS, ATTR_PAGE_CANCELLED, PAGE_SPAN, pageInstruments, reportPageProblem } from "./page-telemetry.ts";
import { addPreloadLinks, preloadLinks } from "./preload.ts";
import { checkedState, type PageState, type PageStateOptions, type StateChange, type StateProblem } from "./state.ts";
import { followTheme, type ReadThemeOptions } from "./theme.ts";

/**
 * The kind of a problem of the page itself:
 *
 * - `page`: the page fails the form check. The page does not mount.
 * - `theme`: the page of the host has no value for a token of the theme. The page does not mount.
 * - `table`: the catalog has no component with the id of the option `table`. The page does not mount.
 * - `runtime`: the code of the runtime did not load. Only `startPage` gives it. The page does not mount.
 * - `view`: the catalog does not have the view of one block. The block shows the reason and the table view of its data.
 */
export type PageMountProblemKind = "page" | "theme" | "table" | "runtime" | "view";

/** A problem of the page itself, as data. */
export interface PageMountProblem {
  readonly kind: PageMountProblemKind;
  /** The key of the block, for the kind `view`. */
  readonly block?: string;
  /** The problem in words. */
  readonly words: string;
  /** The problems with their JSON Pointers, for the kind `page`. */
  readonly problems?: readonly PageProblem[];
  readonly record: ErrorRecord;
}

/** Each problem of a mounted page: of the page, of a block, or of an action or a binding. Each one has its error record. */
export type RuntimeProblem = PageMountProblem | BlockProblem | StateProblem;

/** The options of the mount of a page. The first group is the options of the page state. */
export interface MountPageOptions extends Pick<PageStateOptions, "procedures" | "call" | "adapters" | "runStep" | "shapes" | "link"> {
  /** The catalog of components of the host. */
  readonly catalog: Catalog;
  /** This function gets the state fields with `keep: "link"` after each change of them. The host writes its address. */
  readonly onLink?: (link: Record<string, Json>) => void;
  /**
   * The id of the component of the catalog that shows the data of a block that fails, or of a block whose view is
   * missing. It must take the data of each shape. With no such component, the block shows only the reason.
   */
  readonly table?: string;
  /**
   * The adapter of the modules of the catalog that do not have the type `Mount` of this runtime. For a component of the
   * contract of the entry `/catalog` of splay, use `mountPlan`. The default takes each module as a `Mount`.
   */
  readonly adapt?: AdaptMount;
  /**
   * The theme of the page. The host then gives each change to `setTheme`. With no theme, the runtime reads the theme of
   * the root element of the document and follows it (`followTheme`). Start such a page after its style sheets load.
   */
  readonly theme?: Theme;
  /** The options of the read of the theme, for a page with no option `theme`. */
  readonly readTheme?: ReadThemeOptions;
  /** The options of the module loader and of the preload links. */
  readonly modules?: LoaderOptions;
  /**
   * Add the preload links of the modules to the head of the document. The default is true. With a `load`
   * function of the host, the default is false: the browser cannot fetch a module that is in a bundle.
   */
  readonly preload?: boolean;
  /** The options of the layout: the prefix of the ids, the names of the tab lists and the changes of a tab. */
  readonly layout?: Omit<LayoutOptions, "document">;
  /** The options of the polite live region. The default parent is the container of the page. */
  readonly live?: Omit<LiveRegionOptions, "document">;
  /** The level of the heading of a block title, from 1 to 6. The default is 2, under the heading of the host. */
  readonly headingLevel?: number;
  /** This function gets each problem, with its error record for an error view. The runtime writes nothing on the console. */
  readonly onProblem?: (problem: RuntimeProblem) => void;
}

/** A page after its mount. */
export interface MountedPage {
  /** The state of the page. The host can set a field, for example after a change of the address. */
  readonly state: PageState;
  /** The layout of the page. The host can select a tab. */
  readonly layout: PageLayout;
  /** The value of the page, after its check. */
  readonly value: PageValue;
  /** This function gives the plan of a block with the facts of this moment, or undefined for a key with no block. */
  plan(block: string): BlockPlan | undefined;
  /** This function gives the id of the node of a block: the value of `page.node.id` on each span and log record of it. */
  nodeId(block: string): string;
  /**
   * The end of the first draw of each block: true when each block shows its own component or is hidden. It is false when
   * a block shows a fallback, and after an unmount that came first. The promise does not reject for a problem.
   */
  readonly ready: Promise<boolean>;
  /** This function sets the theme of a page that has the option `theme`. */
  setTheme(theme: Theme): void;
  /** This function stops each read, each call and each component, and it removes the page. A second call does nothing. */
  unmount(): void;
}

const refusedWords = (problems: readonly PageProblem[]): string => `the page does not pass the check: ${problems.map(problemText).join("; ")}`;

/** This function tells if a change can hide a block or show it. */
const conditionChanged = ({ showIf }: Block, change: StateChange): boolean => {
  if (showIf === undefined) return false;
  return "state" in showIf ? change.state.includes(showIf.state) : change.bound.includes(showIf.bind);
};

const seconds = (start: number): number => (performance.now() - start) / 1000;

/**
 * This function draws a page at the end of a container, and it keeps the page current. It takes the value of a stored
 * page (`page.value`). The order of its steps:
 *
 * 1. It checks the page, the theme and the table view. A problem of one of them gives an error, and the container stays empty.
 * 2. It starts the page state, which reads each binding and follows each live source.
 * 3. It adds the preload links of the modules of the plans, and it draws the layout with one slot for each block.
 * 4. It mounts each block. An event of a component starts the actions of the page.
 * 5. After each change of the state, it plans and draws only the blocks that depend on that change.
 *
 * A hidden block has no component in the page. When its condition shows it again, its component is new.
 *
 * Make a page after the start of the telemetry of the host.
 */
export function mountPage(container: Element, page: unknown, options: MountPageOptions): Result<MountedPage, PageMountProblem> {
  const document = container.ownerDocument;
  const { catalog, onProblem } = options;
  const instruments = pageInstruments();
  const span = instruments.tracer.startSpan(PAGE_SPAN);
  const within = trace.setSpan(context.active(), span);
  const pageId = options.layout?.id ?? "page";
  const began = performance.now();
  let ended = false;
  const end = (failure?: string, extra: Attributes = {}): void => {
    if (ended) return;
    ended = true;
    const attributes = failure === undefined ? {} : { [ATTR_ERROR_TYPE]: failure };
    span.setAttributes({ ...attributes, ...extra });
    if (extra[ATTR_PAGE_CANCELLED] === undefined) instruments.mountDuration.record(seconds(began), attributes, within);
    span.end();
  };
  const refuse = (kind: PageMountProblemKind, words: string, problems?: readonly PageProblem[]): Result<never, PageMountProblem> => {
    const record = reportPageProblem(instruments, kind, new Error(words), within);
    end(kind);
    return err({ kind, words, record, ...(problems === undefined ? {} : { problems }) });
  };

  const read = readValue(page, options.shapes === undefined ? {} : { shapes: options.shapes });
  if (read.tag === "err") return refuse("page", refusedWords(read.error), read.error);
  const value: PageValue = read.value;
  const blocks = Object.entries(value.blocks);
  span.setAttribute(ATTR_PAGE_BLOCKS, blocks.length);

  const table = options.table === undefined ? undefined : resolveMajor(catalog, options.table, {});
  if (table?.tag === "err") return refuse("table", `the table view of the page: ${table.error.map((p) => p.words).join("; ")}`);
  const tableView = table === undefined ? undefined : { view: table.value.record.id, module: table.value.module, version: table.value.record.version };

  let { theme } = options;
  let stopTheme: (() => void) | undefined;
  if (theme === undefined) {
    // The follow gives its first change after this function ends, and the mounter is there then.
    const followed = followTheme(document.documentElement, (next) => mounter.setTheme(next), options.readTheme);
    if (followed.tag === "err") return refuse("theme", `the page of the host has no value for ${followed.error.join(", ")}`);
    ({ theme } = followed.value);
    stopTheme = () => followed.value.stop();
  }

  /** The words of the last problem of each binding: the reason of a block whose binding failed, with its cause. */
  const reasons = new Map<string, string>();
  const frames = new Map<string, BlockFrame>();
  const missingViews = new Set<string>();
  let started = false;
  let closed = false;

  const onStateProblem = (problem: StateProblem): void => {
    if (problem.binding !== undefined) reasons.set(problem.binding, problem.record.message);
    onProblem?.(problem);
  };

  /** This function gives the reason of a missing part, and it reports a view that the catalog lacks one time. */
  const withReason = (plan: MissingPlan): MissingPlan => {
    const bind = value.blocks[plan.block]?.bind;
    if (bind !== undefined && state.facts().bound[bind]?.tag === "err") return { ...plan, missing: reasons.get(bind) ?? plan.missing };
    if (!missingViews.has(plan.block)) {
      missingViews.add(plan.block);
      const words = `the block ${plan.block} has no component: ${plan.missing}`;
      const node = nodeId(pageId, plan.block);
      onProblem?.({ kind: "view", block: plan.block, words, record: reportPageProblem(instruments, "view", new Error(words), nodeContext(node, within), { id: plan.block, node }) });
    }
    return plan;
  };

  const draw = (plan: BlockPlan, newData: boolean): void => frames.get(plan.block)?.draw(plan.kind === "missing" ? withReason(plan) : plan, newData);

  const onChange = (change: StateChange): void => {
    if (!started || closed) return;
    for (const [key, block] of blocks) {
      const newData = block.bind !== undefined && change.bound.includes(block.bind);
      if (!newData && !change.calls.includes(key) && !conditionChanged(block, change)) continue;
      // The facts are read again for each block, because an update of a component can change the state.
      draw(planNow(key), newData);
      if (closed) return;
    }
    if (options.onLink !== undefined && change.state.some((field) => value.state[field]?.keep === "link")) options.onLink(linkState(value, state.values()));
  };

  const state = context.with(within, () => checkedState(value, { ...options, follow: true, onChange, onProblem: onStateProblem }));

  const planNow = (key: string): BlockPlan => planBlock(value, key, { catalog, ...state.facts() });
  const plans = planPage(value, { catalog, ...state.facts() });
  const modules = options.modules ?? {};
  if (options.preload ?? modules.load === undefined) addPreloadLinks(document, preloadLinks(plans, modules));

  // A live region says only the changes after it is in the page, so it comes first.
  const live = liveRegion({ parent: container, ...options.live, document });
  const layout = pageLayout(container, value.layout, { ...options.layout, document });
  const mounter = blockMounter({
    loader: moduleLoader(modules),
    theme,
    document,
    live,
    id: pageId,
    onEvent: (block, event, payload) => void state.dispatch(block, event, payload, nodeContext(nodeId(pageId, block))),
    onProblem: (problem) => onProblem?.(problem),
    ...(tableView === undefined ? {} : { table: tableView }),
    ...(options.adapt === undefined ? {} : { adapt: options.adapt }),
  });
  const tablePlan =
    table === undefined || tableView === undefined
      ? undefined
      : (plan: MissingPlan): DrawPlan => ({ kind: "draw", block: plan.block, slot: plan.slot, ...tableView, major: table.value.major, props: {}, ...(plan.data === undefined ? {} : { data: plan.data }) });

  context.with(within, () => {
    for (const [key, block] of blocks) {
      // The check of the page gives each block exactly one place in the layout.
      const slot = layout.slot(key) as HTMLElement;
      frames.set(key, blockFrame({
        document,
        slot,
        key,
        block,
        headingLevel: options.headingLevel ?? 2,
        id: pageId,
        mounter,
        announce: (words, priority) => live.announce(words, priority),
        ...(tablePlan === undefined ? {} : { tablePlan }),
      }));
    }
    for (const plan of plans) draw(plan, true);
  });
  started = true;

  const ready = Promise.all(Array.from(frames.values(), (frame) => frame.ready)).then((drew) => {
    if (closed) return false;
    const good = drew.every(Boolean);
    end(good ? undefined : "block");
    return good;
  });

  return ok({
    state,
    layout,
    value,
    plan: (block) => (Object.hasOwn(value.blocks, block) ? planNow(block) : undefined),
    nodeId: (block) => nodeId(pageId, block),
    ready,
    setTheme: (next) => mounter.setTheme(next),
    unmount() {
      if (closed) return;
      closed = true;
      end(undefined, { [ATTR_PAGE_CANCELLED]: true });
      state.stop();
      stopTheme?.();
      for (const frame of frames.values()) frame.unmount();
      layout.remove();
      live.remove();
    },
  });
}
