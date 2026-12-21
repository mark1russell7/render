// The typed changes of a page and its change algebra. A change sets only a part of the value of the envelope. Thus no
// change can reach a store key: the id, the format, the version, the workspace or the edition.
//
// The change algebra is the hook for the versions and the proposals of coeval (`@mark1russell7/coeval/versions`). The
// type is structural, so this file imports only the type.

import { docEquals, isRecord, type Json } from "@mark1russell7/coeval";
import type { ChangeAlgebra } from "@mark1russell7/coeval/versions";
import { err, ok, type Result } from "@mark1russell7/optional";
import { readTime } from "@mark1russell7/optional/read";
import type { Binding } from "@mark1russell7/splay/bind";
import { layoutShapeProblems, readValue } from "./check.ts";
import { emptyValue, type Block, type LayoutNode, type LayoutPath, type PageAction, type PageProblem, type PageValue, type StateField, type StoredPage } from "./format.ts";
import { problem, problemText } from "./problem.ts";

/** The fields of a block that the change `block.set` sets. */
export const BLOCK_FIELDS = ["view", "major", "props", "bind", "rows", "title", "note", "showIf"] as const;

/** A field of a block. */
export type BlockField = (typeof BLOCK_FIELDS)[number];

/**
 * A place in the layout: the path of a row or a column, and the index of the new item in it. An index equal to the
 * count of items puts the item at the end.
 */
export interface Place {
  readonly parent: LayoutPath;
  readonly index: number;
}

/**
 * A typed change of a page. Each change sets a part of the value of the page envelope.
 *
 * - `block.add` with no place adds only the block. A later change in the same list must place it.
 * - `block.remove` also removes the place of the block in the layout.
 * - `block.move` reads its place in the layout after it takes the block out.
 * - `block.set` with no value removes the field.
 * - `action.set` changes the action with the same id, or adds the action at the end.
 */
export type PageChange =
  | { readonly op: "title.set"; readonly title: string }
  | { readonly op: "layout.set"; readonly layout: LayoutNode }
  | { readonly op: "block.add"; readonly key: string; readonly block: Block; readonly place?: Place }
  | { readonly op: "block.remove"; readonly key: string }
  | { readonly op: "block.move"; readonly key: string; readonly place: Place }
  | { readonly op: "block.set"; readonly key: string; readonly field: BlockField; readonly value?: Json }
  | { readonly op: "binding.set"; readonly key: string; readonly binding: Binding }
  | { readonly op: "binding.remove"; readonly key: string }
  | { readonly op: "action.set"; readonly action: PageAction }
  | { readonly op: "action.remove"; readonly id: string }
  | { readonly op: "action.order"; readonly ids: readonly string[] }
  | { readonly op: "state.set"; readonly key: string; readonly field: StateField }
  | { readonly op: "state.remove"; readonly key: string };

/** The kind of a change. */
export type ChangeOp = PageChange["op"];

/** The fields of each kind of change, after `op`. A field with `?` is optional. */
const CHANGE_FIELDS: Readonly<Record<ChangeOp, readonly string[]>> = {
  "title.set": ["title"],
  "layout.set": ["layout"],
  "block.add": ["key", "block", "place?"],
  "block.remove": ["key"],
  "block.move": ["key", "place"],
  "block.set": ["key", "field", "value?"],
  "binding.set": ["key", "binding"],
  "binding.remove": ["key"],
  "action.set": ["action"],
  "action.remove": ["id"],
  "action.order": ["ids"],
  "state.set": ["key", "field"],
  "state.remove": ["key"],
};

/** The kinds of change, in the order of the documentation. */
export const CHANGE_OPS: readonly ChangeOp[] = Object.keys(CHANGE_FIELDS) as ChangeOp[];

const isPlace = (value: unknown): value is Place =>
  isRecord(value) &&
  Object.keys(value).every((key) => key === "parent" || key === "index") &&
  Array.isArray(value["parent"]) &&
  value["parent"].every((i) => Number.isSafeInteger(i) && (i as number) >= 0) &&
  Number.isSafeInteger(value["index"]) &&
  (value["index"] as number) >= 0;

/**
 * This function gives the problems of the form of one change: its kind, its fields and the types of its keys. The
 * check of the page after the changes finds the other problems. A change has no field for a store key.
 */
export function changeProblems(change: unknown, at: number): PageProblem[] {
  if (!isRecord(change)) return [problem([at], "expected a change: a record with op")];
  const op = change["op"];
  if (typeof op !== "string" || !Object.hasOwn(CHANGE_FIELDS, op)) return [problem([at, "op"], `expected one of ${CHANGE_OPS.join(", ")}`)];
  const fields = CHANGE_FIELDS[op as ChangeOp];
  const out: PageProblem[] = [];
  const names = fields.map((f) => f.replace("?", ""));
  for (const key of Object.keys(change)) {
    if (key !== "op" && !names.includes(key)) out.push(problem([at, key], `expected no key ${key}: the change ${op} has ${names.join(", ")}`));
  }
  for (const f of fields) if (!f.endsWith("?") && !Object.hasOwn(change, f)) out.push(problem([at, f], `expected the key ${f}`));
  for (const key of ["key", "id"]) if (Object.hasOwn(change, key) && typeof change[key] !== "string") out.push(problem([at, key], "expected a text"));
  if (op === "title.set" && typeof change["title"] !== "string") out.push(problem([at, "title"], "expected a text"));
  if (op === "block.set" && !(BLOCK_FIELDS as readonly unknown[]).includes(change["field"])) out.push(problem([at, "field"], `expected one of ${BLOCK_FIELDS.join(", ")}`));
  if (op === "action.order" && !(Array.isArray(change["ids"]) && change["ids"].every((id) => typeof id === "string"))) out.push(problem([at, "ids"], "expected a list of action ids"));
  if (op === "layout.set" && Object.hasOwn(change, "layout")) out.push(...layoutShapeProblems(change["layout"], [at, "layout"]));
  if (change["place"] !== undefined && !isPlace(change["place"])) out.push(problem([at, "place"], "expected { parent: a list of indexes, index: a whole number }"));
  for (const key of ["block", "binding", "action", "field"]) {
    if (key === "field" && op === "block.set") continue;
    if (Object.hasOwn(change, key) && !isRecord(change[key])) out.push(problem([at, key], "expected a record"));
  }
  return out;
}

/** This function tells if a value has the form of a page change. */
export function isPageChange(value: unknown): value is PageChange {
  return changeProblems(value, 0).length === 0;
}

// The apply works on a copy of the value. The copy is JSON: `JSON.parse` makes an own field for each key.
type Mutable = {
  title: string;
  layout: LayoutNode;
  blocks: Record<string, Record<string, Json>>;
  bindings: Record<string, Json>;
  actions: Record<string, Json>[];
  state: Record<string, Json>;
};

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const setOwn = (record: Record<string, unknown>, key: string, value: unknown): void => {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true });
};

/** This function gives the list of the children of a node that a path index walks into, or `undefined` for a leaf. */
function childAt(node: LayoutNode, index: number): LayoutNode | undefined {
  if ("row" in node) return node.row[index];
  if ("column" in node) return node.column[index];
  if ("tabs" in node) return node.tabs[index]?.node;
  return undefined;
}

/** This function gives the node at a path, or `undefined`. */
export function nodeAt(layout: LayoutNode, path: LayoutPath): LayoutNode | undefined {
  let node: LayoutNode | undefined = layout;
  for (const index of path) {
    if (node === undefined) return undefined;
    node = childAt(node, index);
  }
  return node;
}

/** This function gives the path of the place of a block, or `undefined`. */
export function placeOf(layout: LayoutNode, key: string): LayoutPath | undefined {
  if ("block" in layout) return layout.block === key ? [] : undefined;
  const children = "row" in layout ? layout.row : "column" in layout ? layout.column : layout.tabs.map((t) => t.node);
  for (let i = 0; i < children.length; i++) {
    const inner = placeOf(children[i] as LayoutNode, key);
    if (inner !== undefined) return [i, ...inner];
  }
  return undefined;
}

/** This function gives the layout with the node at the path changed by `edit`. It keeps the other nodes. */
function editAt(node: LayoutNode, path: LayoutPath, edit: (node: LayoutNode) => LayoutNode): LayoutNode {
  if (path.length === 0) return edit(node);
  const [index, ...rest] = path as [number, ...number[]];
  if ("row" in node) return { row: node.row.map((c, i) => (i === index ? editAt(c, rest, edit) : c)) };
  if ("column" in node) return { column: node.column.map((c, i) => (i === index ? editAt(c, rest, edit) : c)) };
  if ("tabs" in node) return { tabs: node.tabs.map((t, i) => (i === index ? { label: t.label, node: editAt(t.node, rest, edit) } : t)) };
  return node;
}

/** This function takes the place of a block out of the layout. The node of a tab or the root becomes an empty column. */
function unplace(layout: LayoutNode, key: string): LayoutNode {
  const path = placeOf(layout, key);
  if (path === undefined) return layout;
  if (path.length === 0) return { column: [] };
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1] as number;
  return editAt(layout, parentPath, (parent) => {
    if ("row" in parent) return { row: parent.row.filter((_c, i) => i !== index) };
    if ("column" in parent) return { column: parent.column.filter((_c, i) => i !== index) };
    if ("tabs" in parent) return { tabs: parent.tabs.map((t, i) => (i === index ? { label: t.label, node: { column: [] } } : t)) };
    return parent;
  });
}

/** This function puts a node at a place, or gives the words of the problem. */
function insert(layout: LayoutNode, place: Place, node: LayoutNode): Result<LayoutNode, string> {
  const parent = nodeAt(layout, place.parent);
  // A stored page can hold a layout that is not a node. The `in` operator throws for null and for a value that is not an object.
  if (parent === undefined || typeof parent !== "object" || (parent as unknown) === null) return err(`the layout has no node at [${place.parent.join(", ")}]`);
  const items = "row" in parent ? parent.row : "column" in parent ? parent.column : undefined;
  if (items === undefined) return err(`the node at [${place.parent.join(", ")}] is not a row or a column`);
  if (place.index > items.length) return err(`the index ${place.index} is after the end (${items.length})`);
  const next = [...items.slice(0, place.index), node, ...items.slice(place.index)];
  return ok(editAt(layout, place.parent, () => ("row" in parent ? { row: next } : { column: next })));
}

/** This function applies one change to the copy, or gives the words of the problem. */
function applyOne(page: Mutable, change: PageChange): string | undefined {
  switch (change.op) {
    case "title.set":
      page.title = change.title;
      return undefined;
    case "layout.set":
      page.layout = copy(change.layout);
      return undefined;
    case "block.add": {
      if (Object.hasOwn(page.blocks, change.key)) return `the page has a block ${change.key}`;
      setOwn(page.blocks, change.key, copy(change.block));
      if (change.place === undefined) return undefined;
      const placed = insert(page.layout, change.place, { block: change.key });
      if (placed.tag === "err") return placed.error;
      page.layout = placed.value;
      return undefined;
    }
    case "block.remove":
      if (!Object.hasOwn(page.blocks, change.key)) return `the page has no block ${change.key}`;
      delete page.blocks[change.key];
      page.layout = unplace(page.layout, change.key);
      return undefined;
    case "block.move": {
      if (!Object.hasOwn(page.blocks, change.key)) return `the page has no block ${change.key}`;
      const placed = insert(unplace(page.layout, change.key), change.place, { block: change.key });
      if (placed.tag === "err") return placed.error;
      page.layout = placed.value;
      return undefined;
    }
    case "block.set": {
      const block = Object.hasOwn(page.blocks, change.key) ? page.blocks[change.key] : undefined;
      if (block === undefined) return `the page has no block ${change.key}`;
      if (change.value === undefined) delete block[change.field];
      else setOwn(block, change.field, copy(change.value));
      return undefined;
    }
    case "binding.set":
      setOwn(page.bindings, change.key, copy(change.binding));
      return undefined;
    case "binding.remove":
      if (!Object.hasOwn(page.bindings, change.key)) return `the page has no binding ${change.key}`;
      delete page.bindings[change.key];
      return undefined;
    case "action.set": {
      const action = copy(change.action) as unknown as Record<string, Json>;
      const at = page.actions.findIndex((a) => a["id"] === action["id"]);
      if (at < 0) page.actions.push(action);
      else page.actions[at] = action;
      return undefined;
    }
    case "action.remove": {
      const at = page.actions.findIndex((a) => a["id"] === change.id);
      if (at < 0) return `the page has no action ${change.id}`;
      page.actions.splice(at, 1);
      return undefined;
    }
    case "action.order": {
      const ids = page.actions.map((a) => a["id"]);
      const same = change.ids.length === ids.length && new Set(change.ids).size === ids.length && change.ids.every((id) => ids.includes(id));
      if (!same) return "the order names each action of the page one time";
      page.actions = change.ids.map((id) => page.actions.find((a) => a["id"] === id) as Record<string, Json>);
      return undefined;
    }
    case "state.set":
      setOwn(page.state, change.key, copy(change.field));
      return undefined;
    case "state.remove":
      if (!Object.hasOwn(page.state, change.key)) return `the page has no state field ${change.key}`;
      delete page.state[change.key];
      return undefined;
  }
}

/**
 * This function applies the changes in order. The check of the page examines the result of the whole list. Thus a
 * list can add a block in one change and place it in a later change. The first change that does not fit gives its problems,
 * with the pointer of the change in the list.
 */
export function applyChanges(value: PageValue, changes: readonly PageChange[]): Result<PageValue, readonly PageProblem[]> {
  const page = copy(value) as unknown as Mutable;
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i] as PageChange;
    const form = changeProblems(change, i);
    if (form.length > 0) return err(form);
    const words = applyOne(page, change);
    if (words !== undefined) return err([problem([i], `the change ${change.op} does not fit: ${words}`)]);
  }
  return readValue(page);
}

const blockDiff = (key: string, before: Block, after: Block): PageChange[] => {
  const out: PageChange[] = [];
  for (const field of BLOCK_FIELDS) {
    const a = (before as unknown as Record<string, Json | undefined>)[field];
    const b = (after as unknown as Record<string, Json | undefined>)[field];
    if (docEquals(a, b)) continue;
    out.push(b === undefined ? { op: "block.set", key, field } : { op: "block.set", key, field, value: b });
  }
  return out;
};

/**
 * This function gives the changes from `before` to `after`. Their apply to `before` gives `after`. The order: the
 * removes, then the title, the state fields, the bindings, the blocks, the actions, and the layout last.
 */
export function diffValues(before: PageValue, after: PageValue): PageChange[] {
  const out: PageChange[] = [];
  const afterIds = new Set(after.actions.map((a) => a.id));
  for (const a of before.actions) if (!afterIds.has(a.id)) out.push({ op: "action.remove", id: a.id });
  for (const key of Object.keys(before.bindings)) if (!Object.hasOwn(after.bindings, key)) out.push({ op: "binding.remove", key });
  for (const key of Object.keys(before.blocks)) if (!Object.hasOwn(after.blocks, key)) out.push({ op: "block.remove", key });
  for (const key of Object.keys(before.state)) if (!Object.hasOwn(after.state, key)) out.push({ op: "state.remove", key });
  if (before.title !== after.title) out.push({ op: "title.set", title: after.title });
  for (const [key, field] of Object.entries(after.state)) {
    if (!Object.hasOwn(before.state, key) || !docEquals(before.state[key], field)) out.push({ op: "state.set", key, field });
  }
  for (const [key, binding] of Object.entries(after.bindings)) {
    if (!Object.hasOwn(before.bindings, key) || !docEquals(before.bindings[key], binding)) out.push({ op: "binding.set", key, binding });
  }
  for (const [key, block] of Object.entries(after.blocks)) {
    const old = Object.hasOwn(before.blocks, key) ? before.blocks[key] : undefined;
    if (old === undefined) out.push({ op: "block.add", key, block });
    else out.push(...blockDiff(key, old, block));
  }
  const kept: string[] = before.actions.filter((a) => afterIds.has(a.id)).map((a) => a.id);
  for (const action of after.actions) {
    const old = before.actions.find((a) => a.id === action.id);
    if (old === undefined) kept.push(action.id);
    if (old === undefined || !docEquals(old, action)) out.push({ op: "action.set", action });
  }
  const order = after.actions.map((a) => a.id);
  if (!docEquals(kept, order)) out.push({ op: "action.order", ids: order });
  if (!docEquals(before.layout, after.layout)) out.push({ op: "layout.set", layout: after.layout });
  return out;
}

/** This function gives the words of one change for a person. `before` is the value that the change applies to. */
export function changeText(change: PageChange, before: PageValue): string {
  switch (change.op) {
    case "title.set":
      return `set the title to "${change.title}"`;
    case "layout.set":
      return "set the layout";
    case "block.add":
      return `add the block ${change.key} (${change.block.view})`;
    case "block.remove":
      return `remove the block ${change.key}`;
    case "block.move":
      return `move the block ${change.key}`;
    case "block.set":
      return change.value === undefined ? `remove the ${change.field} of the block ${change.key}` : `set the ${change.field} of the block ${change.key}`;
    case "binding.set":
      return `${Object.hasOwn(before.bindings, change.key) ? "change" : "add"} the binding ${change.key}`;
    case "binding.remove":
      return `remove the binding ${change.key}`;
    case "action.set":
      return `${before.actions.some((a) => a.id === change.action.id) ? "change" : "add"} the action ${change.action.id} (${change.action.label})`;
    case "action.remove":
      return `remove the action ${change.id}`;
    case "action.order":
      return `put the actions in the order ${change.ids.join(", ")}`;
    case "state.set":
      return `${Object.hasOwn(before.state, change.key) ? "change" : "add"} the state field ${change.key}`;
    case "state.remove":
      return `remove the state field ${change.key}`;
  }
}

/**
 * The change algebra of a page, for the versions and the proposals of coeval. The document is the value of the page
 * envelope, so a version or a proposal holds no store key.
 */
export const pageAlgebra: ChangeAlgebra<PageValue, PageChange, PageProblem> = {
  empty: emptyValue,
  diff: diffValues,
  apply: applyChanges,
  read: (data) => readValue(data),
  changeText,
  problemText,
  isChange: isPageChange,
};

/**
 * This function gives the next version of a stored page: the value after the changes, the version plus 1 and the time
 * `at`. It keeps each store key. Changes that change nothing make no version: the result is the same page.
 */
export function nextStored(page: StoredPage, changes: readonly PageChange[], at: string): Result<StoredPage, readonly PageProblem[]> {
  if (readTime(at) === undefined) return err([problem([], "expected the time of the version: an ISO 8601 text with a zone")]);
  const next = applyChanges(page.value, changes);
  if (next.tag === "err") return next;
  if (diffValues(page.value, next.value).length === 0) return ok(page);
  return ok({ ...page, version: page.version + 1, updated: at, value: next.value });
}
