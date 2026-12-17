// The address of a module in the browser, from a draw plan. The loader and the preload links use this one function, so a
// preload link always has the address of the import that follows it.

import { err, ok, type Result } from "@mark1russell7/optional";
import type { ModuleAddress } from "@mark1russell7/splay/catalog";
import type { DrawPlan } from "../plan.ts";

/** The part of a draw plan that names its module: the address and the version. */
export type ModuleRef = Pick<DrawPlan, "module" | "version">;

/** The options of the address of a module. Give the same options to the loader and to `preloadLinks`. */
export interface AddressOptions {
  /** The text before the path of a module: an origin, and a path if the host has one. The default is no text. */
  readonly base?: string;
  /**
   * The address of a version of a module, or `undefined` when the host does not serve that version. The default puts
   * the version in the query: `<base><href>?v=<version>`. A host that ignores the query serves its one version for each
   * plan. Such a host gives this function, and the function gives `undefined` for each other version.
   */
  readonly address?: (module: ModuleAddress, version: string) => string | undefined;
}

/** The reason that a module has no address: the reference is bad, or the host does not serve the version. */
export interface AddressProblem {
  readonly kind: "address" | "version";
  readonly words: string;
}

/** An origin to parse a path against. No request goes to it. */
const ORIGIN = "http://module.invalid";

/**
 * This function tells if a text is a plain path under `/shared/`, the rule of the module address of a catalog. The URL
 * parser changes a path that has a dot segment, a query or a backslash. Thus a path that it does not change has none.
 * A host can decode `%2f` to a separator, so a path with `%` is refused also.
 */
function isSharedPath(href: unknown): href is string {
  return typeof href === "string" && href.startsWith("/shared/") && !href.includes("%") && new URL(href, ORIGIN).pathname === href;
}

/**
 * This function gives the address of the module of a plan, or the problem. A plan can come from a server as JSON, and an
 * import runs code. Thus the function checks the path again, and it refuses an address outside `/shared/`.
 */
export function moduleAddress(plan: ModuleRef, options: AddressOptions = {}): Result<string, AddressProblem> {
  const { module, version } = plan;
  if (!isSharedPath(module.href)) return err({ kind: "address", words: `the module address ${String(module.href)} is not a plain path under /shared/` });
  if (typeof version !== "string" || version === "") return err({ kind: "version", words: `the plan names no version of the module ${module.href}` });
  if (options.address === undefined) return ok(`${options.base ?? ""}${module.href}?v=${encodeURIComponent(version)}`);
  const address = options.address(module, version);
  return address === undefined ? err({ kind: "version", words: `the host serves no version ${version} of the module ${module.href}` }) : ok(`${options.base ?? ""}${address}`);
}
