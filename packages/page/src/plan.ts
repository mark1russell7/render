// The draw plan of a page: one plan for each block, in the order of the layout. The plan is data: the runtime of a host
// draws it. It has the marks of the page format: a cut of rows, a busy or a failed call, a view that the catalog of
// the host lacks, and a block that its condition hides. A plan to draw names its module and the version of the module,
// so that the entry `/runtime` can load the module with no catalog.

import { type Json } from "@mark1russell7/coeval";
import type { Result } from "@mark1russell7/optional";
import { schemaChecker } from "@mark1russell7/optional/schema";
import type { BindError, Bound, StepCut } from "@mark1russell7/splay/bind";
import { resolveMajor, type Catalog, type ModuleAddress } from "@mark1russell7/splay/catalog";
import { plainData } from "./args.ts";
import { placeOf } from "./changes.ts";
import type { Block, LayoutNode, LayoutPath, PageValue } from "./format.ts";

/** The mark of a cut: the block shows `shown` rows of `total`. With no total, the count before the cut is not known. */
export interface Cut {
  readonly shown: number;
  readonly total?: number;
}

/** The mark of a call that a block started: busy until the answer comes, or failed with the reason. */
export type CallMark = { readonly busy: true } | { readonly failed: string };

/** The facts of a draw. */
export interface DrawFacts {
  /** The catalog of components of the host. */
  readonly catalog: Catalog;
  /** The values of the state fields. A field with no value has its initial value. */
  readonly state?: Readonly<Record<string, Json>>;
  /** The result of the bind of each binding, by its key. A binding with no result is not read yet. */
  readonly bound?: Readonly<Record<string, Result<Bound, BindError>>>;
  /** The mark of the call of each block, by the key of the block. */
  readonly calls?: Readonly<Record<string, CallMark>>;
}

/** The plan of a block that draws its component. */
export interface DrawPlan {
  readonly kind: "draw";
  readonly block: string;
  /** The place of the block in the layout of the page. */
  readonly slot: LayoutPath;
  /** The id of the component record. */
  readonly view: string;
  /** The major of the record that draws the block. */
  readonly major: number;
  /** The module that draws the block. */
  readonly module: ModuleAddress;
  /**
   * The version of the module: the SemVer of the record. The catalog has no
   * SemVer for a module that it keeps for an older major. The version is then that major as a text.
   */
  readonly version: string;
  /** The props for that module. */
  readonly props: unknown;
  /** The data of the block: the bound data of its binding, or its inline rows. */
  readonly data?: unknown;
  /** True while the binding of the block has no result. */
  readonly reading?: true;
  /** The mark of cut rows. */
  readonly cut?: Cut;
  /** The mark of the call that the block started. */
  readonly call?: CallMark;
  readonly title?: string;
  readonly note?: string;
}

/**
 * The plan of a block that cannot draw its component: the part `missing` with the reason. With the fallback `table`,
 * the runtime draws the table view of the data in place of the view that the catalog lacks.
 */
export interface MissingPlan {
  readonly kind: "missing";
  readonly block: string;
  /** The place of the block in the layout of the page. */
  readonly slot: LayoutPath;
  /** The reason, in words. */
  readonly missing: string;
  /** `table`: the runtime draws the table view of the data. `none`: there is no data to draw. */
  readonly fallback: "table" | "none";
  readonly data?: unknown;
  readonly call?: CallMark;
  readonly title?: string;
  readonly note?: string;
}

/** The plan of a block that its condition hides. */
export interface HiddenPlan {
  readonly kind: "hidden";
  readonly block: string;
  /** The place of the block in the layout of the page. */
  readonly slot: LayoutPath;
}

/** The plan of one block. */
export type BlockPlan = DrawPlan | MissingPlan | HiddenPlan;

/**
 * This function gives the mark of the cuts of a bind. It uses the part of the first cut. `shown` is the limit of the
 * last cut of that part. `total` is the count before the cut when the part has one cut only. After two cuts, the count
 * before the first cut is not the count that the block can show.
 */
export function cutOf(cuts: readonly StepCut[]): Cut | undefined {
  const first = cuts[0];
  if (first === undefined) return undefined;
  const part = cuts.filter((c) => c.part === first.part);
  const last = part[part.length - 1] as StepCut;
  return part.length === 1 ? { shown: last.limit, total: first.total } : { shown: last.limit };
}

/** This function gives the initial value of each state field that has one. */
export function initialState(value: PageValue): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [key, field] of Object.entries(value.state)) if (field.initial !== undefined) out[key] = plainData(field.initial);
  return out;
}

/** This function gives the values of the state fields that the address of the page keeps (`keep: "link"`). */
export function linkState(value: PageValue, state: Readonly<Record<string, Json>>): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [key, field] of Object.entries(value.state)) {
    if (field.keep === "link" && Object.hasOwn(state, key)) out[key] = state[key] as Json;
  }
  return out;
}

/**
 * This function reads the state values of an address. An address is input from outside: a value goes in only when its
 * field has `keep: "link"` and the value fits the schema of the field. The other values are dropped.
 */
export function readLinkState(value: PageValue, fromLink: Readonly<Record<string, unknown>>): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [key, field] of Object.entries(value.state)) {
    if (field.keep !== "link" || !Object.hasOwn(fromLink, key)) continue;
    const checker = schemaChecker(field.schema);
    if (checker.tag === "ok" && checker.value(fromLink[key]).tag === "ok") out[key] = fromLink[key] as Json;
  }
  return out;
}

const hasRows = (bound: Result<Bound, BindError> | undefined): boolean => {
  if (bound?.tag !== "ok") return false;
  const first = bound.value.shape.parts[0];
  return first !== undefined && (bound.value.data[first.name]?.length ?? 0) > 0;
};

/** This function tells if the condition of a block lets it show. */
export function shows(block: Block, state: Readonly<Record<string, Json>>, bound: DrawFacts["bound"] = {}): boolean {
  const condition = block.showIf;
  if (condition === undefined) return true;
  if ("state" in condition) return Object.hasOwn(state, condition.state) && state[condition.state] !== null;
  return hasRows(Object.hasOwn(bound, condition.bind) ? bound[condition.bind] : undefined);
}

/** This function gives the keys of the blocks in the order of the layout. */
export function layoutOrder(layout: LayoutNode): string[] {
  if ("block" in layout) return [layout.block];
  const children = "row" in layout ? layout.row : "column" in layout ? layout.column : layout.tabs.map((t) => t.node);
  return children.flatMap(layoutOrder);
}

/** This function gives the plan of one block of a page that passed the check. */
export function planBlock(value: PageValue, key: string, facts: DrawFacts): BlockPlan {
  const block = value.blocks[key] as Block;
  const slot = placeOf(value.layout, key) as LayoutPath;
  const state = { ...initialState(value), ...facts.state };
  if (!shows(block, state, facts.bound)) return { kind: "hidden", block: key, slot };
  const text = { ...(block.title === undefined ? {} : { title: block.title }), ...(block.note === undefined ? {} : { note: block.note }) };
  const call = facts.calls !== undefined && Object.hasOwn(facts.calls, key) ? { call: facts.calls[key] as CallMark } : {};
  let data: unknown = block.rows === undefined ? undefined : plainData(block.rows);
  let reading = false;
  let cut: Cut | undefined;
  if (block.bind !== undefined) {
    const bound = facts.bound !== undefined && Object.hasOwn(facts.bound, block.bind) ? facts.bound[block.bind] : undefined;
    if (bound === undefined) reading = true;
    else if (bound.tag === "err") return { kind: "missing", block: key, slot, missing: `the binding ${block.bind} gave no data (${bound.error.stage}: expected ${bound.error.expected}, found ${bound.error.found})`, fallback: "none", ...call, ...text };
    else {
      data = bound.value.data;
      cut = cutOf(bound.value.cuts);
    }
  }
  const resolved = resolveMajor(facts.catalog, block.major === undefined ? block.view : `${block.view}@${block.major}`, plainData(block.props ?? {}));
  if (resolved.tag === "err") {
    const words = resolved.error.map((p) => p.words).join("; ");
    return { kind: "missing", block: key, slot, missing: `the view ${block.view}: ${words}`, fallback: data === undefined ? "none" : "table", ...(data === undefined ? {} : { data }), ...call, ...text };
  }
  return {
    kind: "draw",
    block: key,
    slot,
    view: resolved.value.record.id,
    major: resolved.value.major,
    module: resolved.value.module,
    version: resolved.value.via === "kept" ? String(resolved.value.major) : resolved.value.record.version,
    props: resolved.value.props,
    ...(data === undefined ? {} : { data }),
    ...(reading ? { reading: true as const } : {}),
    ...(cut === undefined ? {} : { cut }),
    ...call,
    ...text,
  };
}

/** This function gives the plan of each block of a page that passed the check, in the order of the layout. */
export function planPage(value: PageValue, facts: DrawFacts): BlockPlan[] {
  return layoutOrder(value.layout).map((key) => planBlock(value, key, facts));
}
