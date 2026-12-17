// @mark1russell7/render-page/runtime: the browser runtime of a page. It loads the modules of the draw plans, and it
// gives the preload links of the page. The root entry stays free of I/O.

export { moduleAddress, type AddressOptions, type AddressProblem, type ModuleRef } from "./address.ts";
export { moduleLoader, type LoadProblem, type LoadProblemKind, type LoadedModule, type LoaderOptions, type ModuleExport, type ModuleLoader } from "./loader.ts";
export { addPreloadLinks, preloadLinks, type PreloadLink } from "./preload.ts";
export { ATTR_MODULE_EXPORT, ATTR_MODULE_VERSION, LOAD_METRICS, LOAD_SPAN, RUNTIME_SCOPE } from "./telemetry.ts";
