// @mark1russell7/render-page/runtime: the browser runtime of a page. It loads the modules of the draw plans, it
// gives the preload links of the page, and it mounts the blocks. The root entry stays free of I/O.

export { moduleAddress, type AddressOptions, type AddressProblem, type ModuleRef } from "./address.ts";
export { ATTR_BLOCK_FALLBACK, ATTR_BLOCK_ID, ATTR_BLOCK_VIEW, ATTR_MOUNT_CANCELLED, ATTR_UPDATE_REASON, BLOCK_METRICS, MOUNT_SPAN, UPDATE_SPAN } from "./block-telemetry.ts";
export { THEME_TOKENS, type Mount, type MountInput, type Mounted, type Theme, type ThemeToken, type ThemeTokens, type TokenName, type ViewInput } from "./contract.ts";
export { FALLBACK_ATTRIBUTE, MISSING_PART, type TableView } from "./fallback.ts";
export { moduleLoader, type LoadProblem, type LoadProblemKind, type LoadedModule, type LoaderOptions, type ModuleExport, type ModuleLoader } from "./loader.ts";
export { BLOCK_ATTRIBUTE, blockMounter, type BlockHandle, type BlockMounter, type BlockProblem, type BlockProblemKind, type MounterOptions } from "./mount.ts";
export { addPreloadLinks, preloadLinks, type PreloadLink } from "./preload.ts";
export { ATTR_MODULE_EXPORT, ATTR_MODULE_VERSION, LOAD_METRICS, LOAD_SPAN, RUNTIME_SCOPE } from "./telemetry.ts";
export { readTheme, type ReadThemeOptions } from "./theme.ts";
