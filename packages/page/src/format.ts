// The form of a page document, format page/1. A page is a stored coeval envelope: the envelope keys `type` and
// `value`, and the store keys beside them. A typed change sets only a part of `value`. The store owns each key beside
// it, so no typed change can set the workspace of a page.

import type { Envelope, Json } from "@mark1russell7/coeval";
import type { ContextAction } from "@mark1russell7/render-context-pool";
import type { CatalogProblem, JsonSchema } from "@mark1russell7/splay/catalog";
import type { Binding } from "@mark1russell7/splay/bind";

/** The text of the format that this package reads and writes. */
export const PAGE_FORMAT = "page/1";

/** The type of the envelope of a page. */
export const PAGE_TYPE = "page";

/** The store keys of a page: the keys beside the envelope. A typed change sets none of them. */
export const STORE_KEYS: readonly string[] = ["format", "id", "version", "updated", "workspace", "edition"];

/** The limits of a page (format page/1). A page over a limit fails the check. */
export const PAGE_LIMITS = {
  /** The largest count of blocks. */
  blocks: 60,
  /** The largest count of bindings. */
  bindings: 40,
  /** The largest count of actions. */
  actions: 60,
  /** The largest depth of the layout tree. The root has the depth 1. */
  layoutDepth: 8,
  /** The largest depth of a JSON value in props, rows and arguments. */
  jsonDepth: 32,
  /** The largest length of a title. */
  title: 200,
} as const;

/**
 * A node of the layout: a row, a column, tabs, or the key of one block. A row becomes a column on a narrow screen.
 * Each block of the page has exactly one place in the layout.
 */
export type LayoutNode =
  | { readonly row: readonly LayoutNode[] }
  | { readonly column: readonly LayoutNode[] }
  | { readonly tabs: readonly LayoutTab[] }
  | { readonly block: string };

/** One tab of a tabs node: its label and its node. */
export interface LayoutTab {
  readonly label: string;
  readonly node: LayoutNode;
}

/**
 * The place of a node in the layout: a list of indexes from the root. In a row or a column, an index selects an item.
 * In tabs, an index selects the node of a tab. The empty list is the root.
 */
export type LayoutPath = readonly number[];

/**
 * A condition on a block. The block shows when the state field has a value (not null), or when the binding gave one
 * row or more. The condition is a name, with no expression.
 */
export type ShowIf = { readonly state: string } | { readonly bind: string };

/** A block: one component of the catalog, its props and the source of its data. */
export interface Block {
  /** The id of a component record of the catalog, for example `chart.time-series`. */
  readonly view: string;
  /** The MAJOR of the record that the block uses. With no major, the block uses the major of the record. */
  readonly major?: number;
  /** The props of the component: JSON. Plain data with the form of an envelope goes in a `lit` document. */
  readonly props?: Json;
  /** The key of a binding of the page. A block has a binding or inline rows, not the two. */
  readonly bind?: string;
  /** The inline data of a shape, for a block with no source: JSON, with the same `lit` rule as the props. */
  readonly rows?: Json;
  /** The title above the block. */
  readonly title?: string;
  /** A note below the block. */
  readonly note?: string;
  /** The condition of the block. With no condition, the block always shows. */
  readonly showIf?: ShowIf;
}

/**
 * A state field of the page, for example a picked id or a window of time.
 *
 * - `schema` is the JSON Schema of the value.
 * - `initial` is the value before the first write. It fits the schema. It has the same `lit` rule as the props.
 * - `keep` tells where the value stays: `view` (the default) until the page closes, `link` in the address of the page.
 */
export interface StateField {
  readonly schema: JsonSchema;
  readonly initial?: Json;
  readonly keep?: "view" | "link";
}

/**
 * An argument of a command: JSON, where an envelope is a reference document or a literal document.
 *
 * - `ref("event", ...keys)` reads the payload of the event.
 * - `ref("names", "state", field, ...keys)` reads a state field of the page.
 * - `{ type: "lit", value }` is a literal that has the form of an envelope.
 */
export type Arg = Json;

/**
 * A call command: one read procedure. The call is a coeval envelope: its type is the path of the procedure, and its
 * value is the input. `into` names the state field that gets the output.
 */
export interface CallCommand {
  readonly call: Envelope;
  readonly into?: string;
}

/** A set command: a write of a state field. With no value, the field gets the payload of the event. */
export interface SetCommand {
  readonly set: string;
  readonly value?: Arg;
}

/** The command of an action. In page/1, an action starts a read procedure, or it writes a state field. */
export type Command = CallCommand | SetCommand;

/**
 * An action of a page: an action of a context pool, the event of a block that starts it, and its command. A page
 * action is a leaf: it has no children. The site writes the confirm words of a write, so a page has none.
 */
export interface PageAction extends Omit<ContextAction, "children"> {
  readonly on: { readonly block: string; readonly event: string };
  readonly command: Command;
}

/** The value of a page envelope: the part of the page that typed changes set. */
export interface PageValue {
  readonly title: string;
  readonly layout: LayoutNode;
  readonly blocks: Readonly<Record<string, Block>>;
  readonly bindings: Readonly<Record<string, Binding>>;
  readonly actions: readonly PageAction[];
  readonly state: Readonly<Record<string, StateField>>;
}

/**
 * A stored page: the envelope (`type` and `value`) and the store keys.
 *
 * - `format` is the version of the format. A format migration reads only this number.
 * - `version` counts the versions of this document. Version n is the replay of the changes of versions 1 to n.
 * - `updated` is the time of the last version, as an ISO 8601 text.
 * - `workspace` names the scope of the page. The store sets it when it makes the page.
 * - `edition` is the number of the shipped copy that a page of a host has. Only a shipped page has it.
 */
export interface StoredPage {
  readonly format: typeof PAGE_FORMAT;
  readonly id: string;
  readonly version: number;
  readonly updated: string;
  readonly workspace: string;
  readonly edition?: number;
  readonly type: typeof PAGE_TYPE;
  readonly value: PageValue;
}

/** A problem of a page: the JSON Pointer (RFC 6901) of the bad field, and the problem in words. */
export type PageProblem = CatalogProblem;

/** This function gives the empty value of a page: no title, an empty column and no blocks. */
export function emptyValue(): PageValue {
  return { title: "", layout: { column: [] }, blocks: {}, bindings: {}, actions: [], state: {} };
}
