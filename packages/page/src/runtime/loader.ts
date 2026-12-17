// The loader of the modules of a page. A page has one loader. The loader imports each module and version one time, also
// when many blocks use it at the same time. Each problem is a value with a kind, so one bad module never stops a page.

import type { ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE } from "@mark1russell7/otel-ts/semconv";
import { err, ok, type Result } from "@mark1russell7/optional";
import type { ModuleAddress } from "@mark1russell7/splay/catalog";
import { context, trace, type Context } from "@opentelemetry/api";
import { moduleAddress, type AddressOptions, type ModuleRef } from "./address.ts";
import { LOAD_SPAN, loadInstruments, moduleAttributes, reportProblem } from "./telemetry.ts";

/**
 * The kind of a load problem:
 *
 * - `address`: the address of the module is not a plain path under `/shared/`.
 * - `version`: the plan names no version, or the host tells that it does not serve the version.
 * - `import`: the import failed. The host does not serve the address, or the module has a defect.
 * - `export`: the module has no function with the name of the export.
 */
export type LoadProblemKind = "address" | "version" | "import" | "export";

/** A problem of a load, as data. */
export interface LoadProblem {
  readonly kind: LoadProblemKind;
  /** The module that the plan names. */
  readonly module: ModuleAddress;
  /** The version that the plan names. */
  readonly version: string;
  /** The problem, in words. */
  readonly words: string;
  /** The error record of the problem, with its causes and its trace link, for an error view. */
  readonly record: ErrorRecord;
}

/** The function that a module exports for a component. */
export type ModuleExport = (...args: never[]) => unknown;

/** A module that a page can use. */
export interface LoadedModule {
  /** The address of the import. */
  readonly url: string;
  /** The export that the plan names. */
  readonly mount: ModuleExport;
}

/** The options of a loader. */
export interface LoaderOptions extends AddressOptions {
  /** The import of an address. The default is the `import()` of the browser. */
  readonly load?: (url: string) => Promise<unknown>;
}

/** The loader of the modules of one page. */
export interface ModuleLoader {
  /**
   * This function gives the module of a plan, or the problem. An import that fails gives a problem, and the promise does
   * not reject. The loader keeps each result, also a problem. Thus a new try needs a new loader.
   */
  load(plan: ModuleRef): Promise<Result<LoadedModule, LoadProblem>>;
}

/** The result of one import, before the check of an export. */
type Imported = Result<unknown, Pick<LoadProblem, "kind" | "words" | "record">>;

const importModule = (url: string): Promise<unknown> => import(/* @vite-ignore */ url) as Promise<unknown>;

/** This function gives an export of a module when it is a function. */
function exportOf(module: unknown, name: string): ModuleExport | undefined {
  if (typeof module !== "object" || module === null || !Object.hasOwn(module, name)) return undefined;
  const value = (module as Readonly<Record<string, unknown>>)[name];
  return typeof value === "function" ? (value as ModuleExport) : undefined;
}

/** This function makes the loader of one page. Make it after the start of the telemetry of the page. */
export function moduleLoader(options: LoaderOptions = {}): ModuleLoader {
  const load = options.load ?? importModule;
  const instruments = loadInstruments();
  const imports = new Map<string, Promise<Imported>>();
  const results = new Map<string, Promise<Result<LoadedModule, LoadProblem>>>();

  const failure = (kind: LoadProblemKind, words: string, plan: ModuleRef, from: Context, cause?: unknown): Pick<LoadProblem, "kind" | "words" | "record"> => ({
    kind,
    words,
    record: reportProblem(instruments, kind, new Error(words, cause === undefined ? {} : { cause }), plan, from),
  });

  const importOnce = async (url: string, plan: ModuleRef): Promise<Imported> => {
    const span = instruments.tracer.startSpan(LOAD_SPAN, { attributes: moduleAttributes(plan) });
    // The context is a value here, because a page with no async context loses the active context at an `await`.
    const within = trace.setSpan(context.active(), span);
    const start = performance.now();
    const seconds = (): number => (performance.now() - start) / 1000;
    try {
      const module = await context.with(within, () => load(url));
      instruments.duration.record(seconds(), {}, within);
      return ok(module);
    } catch (error) {
      instruments.duration.record(seconds(), { [ATTR_ERROR_TYPE]: "import" }, within);
      span.setAttribute(ATTR_ERROR_TYPE, "import");
      return err(failure("import", `the module ${plan.module.href}, version ${plan.version}, did not load`, plan, within, error));
    } finally {
      span.end();
    }
  };

  const loadPlan = async (plan: ModuleRef, from: Context): Promise<Result<LoadedModule, LoadProblem>> => {
    const { module, version } = plan;
    const address = moduleAddress(plan, options);
    if (address.tag === "err") return err({ ...failure(address.error.kind, address.error.words, plan, from), module, version });
    const url = address.value;
    let imported = imports.get(url);
    if (imported === undefined) {
      imported = importOnce(url, plan);
      imports.set(url, imported);
    }
    const got = await imported;
    if (got.tag === "err") return err({ ...got.error, module, version });
    const mount = exportOf(got.value, module.export);
    if (mount === undefined) return err({ ...failure("export", `the module ${module.href}, version ${version}, has no function ${module.export}`, plan, from), module, version });
    return ok({ url, mount });
  };

  return {
    load(plan) {
      const key = JSON.stringify([plan.module.href, plan.version, plan.module.export]);
      let result = results.get(key);
      if (result === undefined) {
        result = loadPlan(plan, context.active());
        results.set(key, result);
      }
      return result;
    },
  };
}
