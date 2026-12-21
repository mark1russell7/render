// The page of ten blocks as a page document, with the catalog and the procedures of its host. The page of code
// (`code.ts`) draws the same blocks by hand. The build puts the preload links of this page in the head of its HTML, as
// a server does.

import type { Catalog, ComponentRecord } from "@mark1russell7/splay/catalog";
import type { PageValue, ProcedureLookup } from "../src/index.ts";

const component = (fields: Pick<ComponentRecord, "id" | "kind" | "accepts" | "module"> & Partial<ComponentRecord>): ComponentRecord => ({
  version: "1.0.0",
  places: ["page"],
  title: fields.id,
  hint: `The fixture ${fields.id}.`,
  icon: [],
  layer: "fixture",
  order: 0,
  props: { type: "object" },
  actions: [],
  fits: [],
  preview: {},
  tests: { fit: [], misfit: [] },
  ...fields,
});

/** The catalog of the fixture host. */
export const SERVICE_CATALOG: Catalog = [
  component({
    id: "fixture.gauge",
    kind: "figures",
    accepts: [],
    module: { href: "/shared/gauge.js", export: "mountGauge" },
    actions: [{ event: "pick", payload: { type: "object" }, says: "A person picks the level." }],
  }),
  component({
    id: "fixture.counter",
    kind: "figures",
    accepts: [],
    module: { href: "/shared/counter.js", export: "mountCounter" },
    actions: [{ event: "refresh", payload: { type: "object" }, says: "A person asks for a new count." }],
  }),
  component({ id: "fixture.table", kind: "table", accepts: [{ shape: "table" }], module: { href: "/shared/table.js", export: "mountTable" } }),
  component({ id: "fixture.broken", kind: "figures", accepts: [], module: { href: "/shared/faulty.js", export: "mountBroken" } }),
];

/** The two read procedures of the host. */
export const SERVICE_PROCEDURES: ProcedureLookup = (name) => (name === "services.list" || name === "hosts.list" ? { effect: "read", page: true } : undefined);

const gauge = (label: string, level: number) => ({ view: "fixture.gauge", props: { label, level } });
const counter = (label: string, value: number) => ({ view: "fixture.counter", props: { label, value } });
const rows = { rows: { fields: {} } };

/**
 * The page of ten blocks. It is data only, as a page from a store. The table of the services reads its rows with the field `least`, and an event of the first
 * gauge writes that field.
 */
export const SERVICE_PAGE: PageValue = {
  title: "Service metrics",
  layout: {
    column: [
      { row: [{ block: "api" }, { block: "web" }] },
      {
        tabs: [
          { label: "Tables", node: { row: [{ block: "services" }, { block: "hosts" }] } },
          { label: "Counts", node: { row: [{ block: "requests" }, { block: "errors" }, { block: "users" }, { block: "queue" }] } },
          { label: "Stores", node: { column: [{ block: "db" }, { block: "cache" }] } },
        ],
      },
    ],
  },
  blocks: {
    api: gauge("API load", 3),
    web: gauge("Web load", 5),
    services: { view: "fixture.table", bind: "services", title: "Services", note: "Pick a level to keep the services with that load or more." },
    hosts: { view: "fixture.table", bind: "hosts", title: "Hosts" },
    requests: counter("Requests", 42),
    errors: counter("Errors", 7),
    users: counter("Users", 18),
    queue: counter("Queue", 64),
    db: gauge("Database load", 2),
    cache: gauge("Cache load", 4),
  },
  bindings: {
    services: { source: { kind: "procedure", name: "services.list", args: { least: { $state: "least" } } }, shape: "table", map: rows },
    hosts: { source: { kind: "procedure", name: "hosts.list" }, shape: "table", map: rows },
  },
  actions: [{ id: "least", label: "Keep the services with this load", on: { block: "api", event: "pick" }, command: { set: "least", value: { type: "ref", value: ["event", "level"] } } }],
  state: { least: { schema: { type: "number" }, initial: 0, keep: "link" } },
};

/** A page with one good block and three blocks that fail: a view that the catalog lacks, a mount that throws and a refused read. */
export const FAULT_PAGE: PageValue = {
  title: "Faults",
  layout: { column: [{ block: "good" }, { block: "gone" }, { block: "broken" }, { block: "refused" }] },
  blocks: {
    good: gauge("API load", 3),
    gone: { view: "fixture.absent", title: "Places", rows: { rows: [{ id: "north", load: 1 }] } },
    broken: { view: "fixture.broken", title: "Broken", rows: { rows: [{ id: "south", load: 2 }] } },
    refused: { view: "fixture.table", bind: "secret", title: "Refused" },
  },
  bindings: { secret: { source: { kind: "procedure", name: "users.delete" }, shape: "table", map: rows } },
  actions: [],
  state: {},
};
