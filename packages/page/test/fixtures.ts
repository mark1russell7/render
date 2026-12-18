// The fixtures of the tests: a small catalog of components, the procedures of a host, and a sample page.

import { readFileSync } from "node:fs";
import { ref } from "@mark1russell7/coeval";
import type { Catalog, ComponentRecord } from "@mark1russell7/splay/catalog";
import { eventRef, stateRef } from "../src/args.ts";
import type { PageValue, StoredPage } from "../src/format.ts";
import type { ProcedureFacts, ProcedureLookup } from "../src/host.ts";

const record = (fields: Partial<ComponentRecord> & Pick<ComponentRecord, "id" | "kind" | "version" | "accepts" | "props" | "module">): ComponentRecord => ({
  places: ["page"],
  title: fields.id,
  hint: `The component ${fields.id}.`,
  icon: [],
  layer: "base",
  order: 0,
  actions: [],
  fits: [],
  preview: {},
  tests: { fit: [], misfit: [] },
  ...fields,
});

/** A catalog of three components. The chart keeps the module of its major 1. */
export const CATALOG: Catalog = [
  record({
    id: "table.rows",
    kind: "table",
    version: "1.0.0",
    accepts: [{ shape: "table" }],
    props: { type: "object" },
    actions: [{ event: "pick", payload: { type: "object" }, says: "A person picks a row." }],
    module: { href: "/shared/table.js", export: "mountTable" },
  }),
  record({
    id: "chart.time-series",
    kind: "chart",
    version: "2.0.0",
    accepts: [{ shape: "time-series" }],
    props: { type: "object", properties: { yLabel: { type: "string" } }, additionalProperties: false },
    actions: [{ event: "zoom", payload: { type: "object" }, says: "A person zooms to a window of time." }],
    module: { href: "/shared/chart.js", export: "mountChart" },
    majors: [{ major: 1, module: { href: "/shared/chart-1.js", export: "mountChart" }, props: { type: "object" } }],
  }),
  record({
    id: "text.note",
    kind: "text",
    version: "1.0.0",
    accepts: [],
    props: { type: "object", required: ["body"], properties: { body: { type: "string" } } },
    module: { href: "/shared/note.js", export: "mountNote" },
  }),
];

const FACTS: Readonly<Record<string, ProcedureFacts>> = {
  "metrics.read": { effect: "read", page: true },
  "errors.list": { effect: "read", page: true },
  "users.list": { effect: "read", page: false },
  "pages.save": { effect: "write", page: false },
  "pages.publish": { effect: "write", page: true },
  "items.search": { effect: "read", page: true },
};

/** The procedures of the test host. */
export const PROCEDURES: ProcedureLookup = (name) => (Object.hasOwn(FACTS, name) ? FACTS[name] : undefined);

/** This function gives the value of the sample page: four blocks in rows, a column and tabs, two bindings and two actions. */
export function sampleValue(): PageValue {
  return {
    title: "Service metrics",
    layout: {
      column: [
        { row: [{ block: "picker" }, { block: "latency" }] },
        { tabs: [{ label: "Errors", node: { block: "errors" } }, { label: "Notes", node: { column: [{ block: "note" }] } }] },
      ],
    },
    blocks: {
      picker: { view: "table.rows", rows: { rows: [{ id: "api" }, { id: "web" }] }, title: "Services" },
      latency: { view: "chart.time-series", bind: "latency", props: { yLabel: "ms" }, showIf: { state: "service" } },
      errors: { view: "table.rows", bind: "errors" },
      note: { view: "text.note", props: { body: "The errors of the last hour." }, showIf: { bind: "errors" } },
    },
    bindings: {
      latency: {
        source: { kind: "procedure", name: "metrics.read", args: { service: { $state: "service" } } },
        shape: "time-series",
        map: { points: { fields: { time: "t", value: "v" } } },
        steps: [{ program: { take: 100 }, limit: 100, budgetMs: 50 }],
      },
      errors: { source: { kind: "procedure", name: "errors.list" }, shape: "table", map: { rows: { fields: {} } } },
    },
    actions: [
      { id: "pick", label: "Pick the service", on: { block: "picker", event: "pick" }, command: { set: "service", value: ref("event", "id") } },
      {
        id: "load",
        label: "Load the detail",
        on: { block: "picker", event: "pick" },
        command: { call: { type: "metrics.read", value: { service: stateRef("service"), window: { type: "lit", value: { type: "hour", value: 1 } } } }, into: "detail" },
      },
    ],
    state: {
      service: { schema: { type: ["string", "null"] }, initial: null, keep: "link" },
      detail: { schema: true },
    },
  };
}

/** This function gives the sample page as a stored page of version 1. */
export function samplePage(): StoredPage {
  return { format: "page/1", id: "service-metrics", version: 1, updated: "2026-12-12T00:00:00Z", workspace: "team-a", type: "page", value: sampleValue() };
}

/** This function gives a deep copy of JSON data, for a test that changes it. */
export function copyJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** One attack of the fixture: an action of a guest page, the stage of the check that refuses it, and the pointer. */
export interface Attack {
  readonly name: string;
  readonly stage: "form" | "host";
  readonly pointer: string;
  readonly action: Record<string, unknown>;
}

/** The attack fixture: a guest page that tries a write as the owner of the workspace. */
export interface AttackFixture {
  readonly about: string;
  readonly page: StoredPage;
  readonly attacks: readonly Attack[];
  readonly changes: readonly { readonly name: string; readonly change: unknown }[];
}

/** This function reads the attack fixture from its JSON file. */
export function attackFixture(): AttackFixture {
  return JSON.parse(readFileSync(new URL("./fixtures/attack-guest-write.json", import.meta.url), "utf8")) as AttackFixture;
}

/** A text field of the catalog: it emits `change` with the text of the field. */
export const FIELD: ComponentRecord = record({
  id: "field.text",
  kind: "text",
  version: "1.0.0",
  accepts: [],
  props: { type: "object", properties: { label: { type: "string" } } },
  actions: [{ event: "change", payload: { type: "object", properties: { text: { type: "string" } } }, says: "A person types in the field." }],
  module: { href: "/shared/field.js", export: "mountField" },
});

/** The items of the read procedure `items.search` of the test host. */
export const ITEMS: readonly { readonly id: string; readonly name: string }[] = [
  { id: "a1", name: "apple" },
  { id: "a2", name: "apricot" },
  { id: "b1", name: "banana" },
  { id: "c1", name: "cherry" },
  { id: "g1", name: "grape" },
];

/** This function is the read procedure `items.search`: the items whose name has the text `q`. */
export function searchItems(q: unknown): { id: string; name: string }[] {
  const text = typeof q === "string" ? q : "";
  return ITEMS.filter((item) => item.name.includes(text)).map((item) => ({ ...item }));
}

/**
 * This function gives the filter page: a text field and two lists. The list `list` reads `items.search` through its
 * binding, with the filter as its argument. The list `hits` shows the state field `found`, which a call action fills.
 */
export function filterValue(): PageValue {
  return {
    title: "Items",
    layout: { column: [{ block: "filter" }, { row: [{ block: "list" }, { block: "hits" }] }] },
    blocks: {
      filter: { view: "field.text", props: { label: "Filter" } },
      list: { view: "table.rows", bind: "items" },
      hits: { view: "table.rows", bind: "found" },
    },
    bindings: {
      items: { source: { kind: "procedure", name: "items.search", args: { q: { $state: "filter" } } }, shape: "table", map: { rows: { fields: {} } } },
      found: { source: { kind: "state", name: "found" }, shape: "table", map: { rows: { fields: {} } } },
    },
    actions: [
      { id: "type", label: "Filter the items", on: { block: "filter", event: "change" }, command: { set: "filter", value: eventRef("text") } },
      { id: "search", label: "Search the items", on: { block: "filter", event: "change" }, command: { call: { type: "items.search", value: { q: stateRef("filter") } }, into: "found" } },
    ],
    state: {
      filter: { schema: { type: "string" }, initial: "", keep: "link" },
      found: { schema: { type: "array" }, initial: [] },
    },
  };
}
