// @mark1russell7/render-page/runtime: the browser runtime of a page. `mountPage` draws a page document and keeps it
// current. The other functions are its parts, for a host that joins them itself. The runtime loads the modules of the
// draw plans, it gives the preload links of the page, and it mounts the blocks. It keeps the state of the page in the
// node store of render, and it runs the actions of the page. It draws the layout with the roles of a tab list, and it
// has the polite live region of the page. The root entry stays free of I/O.

export { moduleAddress, type AddressOptions, type AddressProblem, type ModuleRef } from "./address.ts";
export { ATTR_BLOCK_FALLBACK, ATTR_BLOCK_ID, ATTR_BLOCK_VIEW, ATTR_MOUNT_CANCELLED, ATTR_UPDATE_REASON, BLOCK_METRICS, MOUNT_SPAN, UPDATE_SPAN, type BlockPart } from "./block-telemetry.ts";
export { mountPlan, type ComponentInput, type ComponentLogger, type ComponentMount, type ComponentTelemetry, type MountPlanOptions, type MountedComponent } from "./component.ts";
export { THEME_TOKENS, type Mount, type MountInput, type Mounted, type Theme, type ThemeToken, type ThemeTokens, type TokenName, type ViewInput } from "./contract.ts";
export { FALLBACK_ATTRIBUTE, MISSING_PART, type TableView } from "./fallback.ts";
export { MARK_ATTRIBUTE, MISSING_ATTRIBUTE, NOTE_ATTRIBUTE, TITLE_ATTRIBUTE, planMarks, type MarkKind, type PlanMark } from "./frame.ts";
export { ATTR_TAB_CAUSE, LAYOUT_ATTRIBUTE, LAYOUT_METRICS, ROW_BREAK_PX, SLOT_ATTRIBUTE, pageLayout, tabKeyTarget, type LayoutOptions, type PageLayout, type TabCause, type TabListName } from "./layout.ts";
export { ATTR_LIVE_OUTCOME, LIVE_ATTRIBUTE, LIVE_GAP_MS, LIVE_METRICS, liveGate, liveRegion, type LiveClock, type LiveGate, type LiveOutcome, type LivePriority, type LiveRegion, type LiveRegionOptions } from "./live.ts";
export { moduleLoader, type LoadProblem, type LoadProblemKind, type LoadedModule, type LoaderOptions, type ModuleExport, type ModuleLoader } from "./loader.ts";
export { BLOCK_ATTRIBUTE, blockMounter, type AdaptMount, type BlockHandle, type BlockMounter, type BlockProblem, type BlockProblemKind, type MounterOptions } from "./mount.ts";
export { ACTION_SPAN, ATTR_ACTION_COMMAND, ATTR_ACTION_ID, ATTR_ACTION_PROCEDURE, ATTR_BINDING_ID, ATTR_BINDING_SOURCE, ATTR_STALE, BINDING_SPAN, STATE_METRICS } from "./action-telemetry.ts";
export { ATTR_NODE_ID, nodeContext, nodeIdOf } from "./node-context.ts";
export { ATTR_PAGE_BLOCKS, ATTR_PAGE_CANCELLED, PAGE_METRICS, PAGE_SPAN } from "./page-telemetry.ts";
export { mountPage, type MountPageOptions, type MountedPage, type PageMountProblem, type PageMountProblemKind, type RuntimeProblem } from "./page.ts";
export { addPreloadLinks, preloadLinks, type PreloadLink } from "./preload.ts";
export { ATTR_MODULE_EXPORT, ATTR_MODULE_VERSION, LOAD_METRICS, LOAD_SPAN, RUNTIME_SCOPE } from "./telemetry.ts";
export {
  PROCEDURE_SOURCE,
  STATE_SOURCE,
  bindNode,
  bindingReads,
  boundNode,
  callNode,
  pageState,
  stateNode,
  type ActionOutcome,
  type CallRequest,
  type PageCaller,
  type PageState,
  type PageStateOptions,
  type PageStore,
  type StateChange,
  type StateProblem,
  type StateProblemKind,
} from "./state.ts";
export { REDUCED_MOTION, followTheme, readTheme, type FollowedTheme, type ReadThemeOptions } from "./theme.ts";
