// The preload links of a page: one `modulepreload` link for each module and version of its draw plans. The browser then
// starts to load the modules before the first import.

import type { BlockPlan } from "../plan.ts";
import { moduleAddress, type AddressOptions } from "./address.ts";

/** A preload link as data: the attributes of one `<link>` in the head of the page. */
export interface PreloadLink {
  readonly rel: "modulepreload";
  readonly href: string;
}

/**
 * This function gives the preload links of the draw plans of a page, in the order of the plans. Two blocks of one module
 * and version give one link. A hidden block and a missing block give no link. A plan with a bad address gives no link
 * also: the loader gives its problem.
 */
export function preloadLinks(plans: readonly BlockPlan[], options: AddressOptions = {}): PreloadLink[] {
  const addresses = new Set<string>();
  for (const plan of plans) {
    if (plan.kind !== "draw") continue;
    const address = moduleAddress(plan, options);
    if (address.tag === "ok") addresses.add(address.value);
  }
  return Array.from(addresses, (href) => ({ rel: "modulepreload", href }));
}

/**
 * This function adds the links to the head of a document. It adds no link that the head has already, so a host can use
 * it after each new plan of the page.
 */
export function addPreloadLinks(document: Document, links: readonly PreloadLink[]): void {
  const present = new Set(Array.from(document.head.querySelectorAll('link[rel="modulepreload"]'), (link) => link.getAttribute("href")));
  for (const { rel, href } of links) {
    if (present.has(href)) continue;
    present.add(href);
    const link = document.createElement("link");
    link.setAttribute("rel", rel);
    link.setAttribute("href", href);
    document.head.append(link);
  }
}
