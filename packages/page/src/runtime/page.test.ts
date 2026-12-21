import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import type { SourceAdapter } from "@mark1russell7/splay/bind";
import { context, SpanStatusCode } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { countNodes, FakeDocument, type FakeNode } from "../../test/dom.ts";
import { CATALOG, FIELD, filterValue, PROCEDURES, sampleValue, searchItems } from "../../test/fixtures.ts";
import { DARK, LIGHT } from "../../test/themes.ts";
import type { PageValue } from "../format.ts";
import { planPage } from "../plan.ts";
import { BINDING_SPAN } from "./action-telemetry.ts";
import { MOUNT_SPAN } from "./block-telemetry.ts";
import type { Mount, MountInput, Theme } from "./contract.ts";
import { FALLBACK_ATTRIBUTE } from "./fallback.ts";
import { MARK_ATTRIBUTE, MISSING_ATTRIBUTE, NOTE_ATTRIBUTE, planMarks, TITLE_ATTRIBUTE } from "./frame.ts";
import { SLOT_ATTRIBUTE } from "./layout.ts";
import { LIVE_ATTRIBUTE } from "./live.ts";
import { mountPage, type MountedPage, type MountPageOptions, type RuntimeProblem } from "./page.ts";
import { ATTR_PAGE_BLOCKS, ATTR_PAGE_CANCELLED, PAGE_METRICS, PAGE_SPAN } from "./page-telemetry.ts";
import type { CallRequest } from "./state.ts";
import { REDUCED_MOTION } from "./theme.ts";

const HOST_CATALOG = [...CATALOG, FIELD];

/** This function gives each node of a tree and of its shadow roots, in the order of the page. */
const nodesOf = (node: FakeNode): FakeNode[] => [node, ...(node.shadowRoot === undefined ? [] : nodesOf(node.shadowRoot)), ...node.children.flatMap(nodesOf)];

/** This function gives the nodes that have an attribute. */
const withAttribute = (node: FakeNode, name: string): FakeNode[] => nodesOf(node).filter((n) => n.attributes.has(name));

/** The words of a node and of the nodes in it. A hidden node has no words. */
const wordsOf = (node: FakeNode): string[] => (node.hidden ? [] : [...(node.textContent === "" ? [] : [node.textContent]), ...(node.shadowRoot === undefined ? [] : wordsOf(node.shadowRoot)), ...node.children.flatMap(wordsOf)]);

/** The state of one component of the fixture. */
interface Component {
  readonly block: string;
  readonly input: MountInput;
  updates: number;
  unmounted: boolean;
}

/** A host with a false DOM. Each component shows its data as JSON in one node. The module `broken` does not load. */
const host = (page: unknown, { theme = LIGHT, ...options }: Partial<Omit<MountPageOptions, "theme">> & { readonly theme?: Theme | "follow" } = {}, document = new FakeDocument()) => {
  const components: Component[] = [];
  const calls: CallRequest[] = [];
  const problems: RuntimeProblem[] = [];
  const said: string[] = [];
  const mount: Mount = (root, input) => {
    const node = (root as unknown as FakeNode).ownerDocument!.createElement("output");
    (root as unknown as FakeNode).append(node);
    // The fixture finds its block by its root, because a component does not know its place.
    const block = withAttribute(document.body, SLOT_ATTRIBUTE).find((slot) => nodesOf(slot).includes(node))?.attributes.get(SLOT_ATTRIBUTE) ?? "";
    const made: Component = { block, input, updates: 0, unmounted: false };
    components.push(made);
    const draw = ({ data }: { readonly data?: unknown }): void => {
      node.textContent = JSON.stringify(data ?? null);
    };
    draw(input);
    return {
      update(next) {
        made.updates += 1;
        draw(next);
      },
      unmount() {
        made.unmounted = true;
      },
    };
  };
  const result = mountPage(document.body as unknown as Element, page, {
    catalog: HOST_CATALOG,
    procedures: PROCEDURES,
    call: (request) => {
      calls.push(request);
      return Promise.resolve(request.procedure === "items.search" ? searchItems((request.input as { q?: unknown }).q) : [{ id: "x" }]);
    },
    ...(theme === "follow" ? {} : { theme }),
    modules: { load: (url) => (url.includes("broken") ? Promise.reject(new Error("404")) : Promise.resolve({ mountTable: mount, mountChart: mount, mountNote: mount, mountField: mount })) },
    onProblem: (problem) => void problems.push(problem),
    live: { gapMs: 0, clock: { now: () => said.length, after: () => () => undefined } },
    ...options,
  });
  const mounted = (): MountedPage => {
    if (result.tag === "err") throw new Error(result.error.words);
    return result.value;
  };
  const slot = (key: string): FakeNode => withAttribute(document.body, SLOT_ATTRIBUTE).find((n) => n.attributes.get(SLOT_ATTRIBUTE) === key)!;
  const live = (block: string): Component => components.find((c) => c.block === block && !c.unmounted)!;
  /** This function gives the words of the live region. */
  const liveWords = (): string[] => wordsOf(withAttribute(document.body, LIVE_ATTRIBUTE)[0]!);
  return { document, result, mounted, slot, live, components, calls, problems, liveWords };
};

/** This function lets the promises of the loads and of the reads end. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** A source of the host that a test drives: it keeps each follow, and it sends an output to the follows that live. */
const driven = () => {
  const follows: { readonly args: unknown; readonly emit: (output: unknown) => void; readonly fail: (cause: unknown) => void; stopped: boolean }[] = [];
  const adapter: SourceAdapter = {
    read: () => [],
    subscribe({ args }, emit, fail) {
      const follow = { args, emit, fail, stopped: false };
      follows.push(follow);
      return () => {
        follow.stopped = true;
      };
    },
  };
  const active = () => follows.filter((f) => !f.stopped);
  return { adapter, follows, active, emit: (output: unknown) => active().forEach((f) => f.emit(output)), fail: (cause: unknown) => active().forEach((f) => f.fail(cause)) };
};

/** A page with one list of a live source, whose read uses the field `filter`, and a note that shows when the list has a row. */
const liveValue = (): PageValue => ({
  title: "Live",
  layout: { column: [{ block: "list" }, { block: "note" }] },
  blocks: {
    list: { view: "table.rows", bind: "rows", title: "Items" },
    note: { view: "text.note", props: { body: "There are items." }, showIf: { bind: "rows" } },
  },
  bindings: { rows: { source: { kind: "feed", name: "items", args: { q: { $state: "filter" } } }, shape: "table", map: { rows: { fields: {} } } } },
  actions: [],
  state: { filter: { schema: { type: "string" }, initial: "" } },
});

describe("the mount of a page", () => {
  it("draws each block in its slot, in the order of the layout, with its data", async () => {
    const { document, mounted, slot, problems } = host(filterValue());
    expect(await mounted().ready).toBe(true);
    await mounted().state.settled();
    expect(withAttribute(document.body, SLOT_ATTRIBUTE).map((n) => n.attributes.get(SLOT_ATTRIBUTE))).toEqual(["filter", "list", "hits"]);
    expect(wordsOf(slot("list"))).toEqual([JSON.stringify({ rows: searchItems("") })]);
    expect(problems).toEqual([]);
  });

  it("draws the title as a heading that names the block, the note and the mark of cut rows", async () => {
    const page = filterValue();
    const { mounted, slot } = host(
      { ...page, blocks: { ...page.blocks, list: { ...page.blocks["list"]!, title: "Found items", note: "From the store." } }, bindings: { ...page.bindings, items: { ...page.bindings["items"]!, steps: [{ program: {}, limit: 2, budgetMs: 5 }] } } },
      { headingLevel: 3, runStep: (_step, rows) => ({ tag: "ok", value: rows }), layout: { id: "store" } },
    );
    await mounted().state.settled();
    await mounted().ready;
    const list = slot("list");
    const title = withAttribute(list, TITLE_ATTRIBUTE)[0]!;
    expect([title.tag, title.textContent, title.id]).toEqual(["h3", "Found items", "store-block-list-title"]);
    expect([list.getAttribute("role"), list.getAttribute("aria-labelledby")]).toEqual(["group", title.id]);
    expect(withAttribute(list, NOTE_ATTRIBUTE).map((n) => n.textContent)).toEqual(["From the store."]);
    expect(withAttribute(list, MARK_ATTRIBUTE).map((n) => [n.getAttribute(MARK_ATTRIBUTE), n.textContent])).toEqual([["cut", "The block shows 2 of 5 rows."]]);
    // A block with no title is not a group, because the group has no name.
    expect(slot("hits").getAttribute("role")).toBeNull();
  });

  it("starts the actions of an event, and updates only the blocks that depend on the change", async () => {
    const { mounted, slot, live, calls } = host(filterValue());
    await mounted().ready;
    await mounted().state.settled();
    const before = [live("filter").updates, live("list").updates];
    live("filter").input.emit("change", { text: "ap" });
    await settle();
    await mounted().state.settled();
    const found = JSON.stringify({ rows: searchItems("ap") });
    expect([wordsOf(slot("list")), wordsOf(slot("hits"))]).toEqual([[found], [found]]);
    expect(calls.at(-1)?.input).toEqual({ q: "ap" });
    // The field shows no data and no state, so it has no update. The list has one for its new rows.
    expect([live("filter").updates, live("list").updates]).toEqual([before[0], before[1]! + 1]);
  });

  it("marks a call that runs and a call that failed, and does not update the component for them", async () => {
    let fail: (error: Error) => void = () => undefined;
    const page = filterValue();
    const { mounted, slot, live, liveWords, problems } = host(
      { ...page, actions: page.actions.filter((a) => a.id === "search") },
      { call: (request) => (request.from === "search" ? new Promise((_, reject) => (fail = reject)) : []) },
    );
    await mounted().ready;
    const { updates } = live("filter");
    live("filter").input.emit("change", { text: "ap" });
    const marks = () => withAttribute(slot("filter"), MARK_ATTRIBUTE).map((n) => n.textContent);
    expect([marks(), slot("filter").getAttribute("aria-busy")]).toEqual([["The action runs."], "true"]);
    fail(new Error("no route, api_key=abcdefghijklmnop1234"));
    await settle();
    expect(slot("filter").getAttribute("aria-busy")).toBe("false");
    expect(marks()).toHaveLength(1);
    expect(marks()[0]).toMatch(/^The action failed: no route/u);
    // The words on the page come from the error record, so they hold no secret.
    expect(marks()[0]).not.toContain("abcdefghijklmnop1234");
    expect(liveWords()).toEqual(marks());
    expect(live("filter").updates).toBe(updates);
    expect(problems.map((p) => p.kind)).toEqual(["call"]);
  });

  it("shows and hides a block with its condition, and gives a hidden block no component", async () => {
    const page = sampleValue();
    const { mounted, slot, components, live } = host({ ...page, bindings: { ...page.bindings, latency: { ...page.bindings["latency"]!, steps: [] } } }, { call: ({ procedure }) => (procedure === "metrics.read" ? [{ t: 1, v: 2 }] : [{ id: "x" }]) });
    await mounted().ready;
    expect(slot("latency").hidden).toBe(true);
    expect(components.some((c) => c.block === "latency")).toBe(false);
    mounted().state.set("service", "api");
    await settle();
    expect(slot("latency").hidden).toBe(false);
    const first = components.find((c) => c.block === "latency")!;
    // Another value of the field does not change the condition, so the component stays.
    mounted().state.set("service", "web");
    await settle();
    expect(live("latency")).toBe(first);
    mounted().state.set("service", null);
    expect([slot("latency").hidden, first.unmounted, wordsOf(slot("latency"))]).toEqual([true, true, []]);
  });

  it("follows a live source, and follows it again with the new arguments after a change of the state", async () => {
    const feed = driven();
    const { mounted, slot, liveWords } = host(liveValue(), { adapters: { feed: feed.adapter } });
    await mounted().ready;
    expect(slot("list").getAttribute("aria-busy")).toBe("true");
    expect(withAttribute(slot("list"), MARK_ATTRIBUTE).map((n) => n.textContent)).toEqual(["The page reads the data."]);
    feed.emit([{ id: "a" }]);
    feed.emit([{ id: "a" }, { id: "b" }]);
    expect(wordsOf(slot("list"))).toEqual(["Items", JSON.stringify({ rows: [{ id: "a" }, { id: "b" }] })]);
    expect(slot("note").hidden).toBe(false);
    mounted().state.set("filter", "b");
    expect(feed.follows.map((f) => [f.args, f.stopped])).toEqual([[{ q: "" }, true], [{ q: "b" }, false]]);
    // An output of the old follow changes nothing, and the last data stays until the new follow has some.
    feed.follows[0]!.emit([]);
    expect(wordsOf(slot("list"))[1]).toContain('"b"');
    feed.emit([]);
    expect(slot("note").hidden).toBe(true);
    expect(liveWords()).toEqual([]);
    mounted().unmount();
    expect(feed.active()).toEqual([]);
  });

  it("gives the reason of a binding that fails with its cause, and shows the component again after a good result", async () => {
    const feed = driven();
    const { mounted, slot, problems, liveWords, components } = host(liveValue(), { adapters: { feed: feed.adapter } });
    await mounted().ready;
    feed.emit([{ id: "a" }]);
    feed.fail(new Error("the feed closed"));
    const missing = () => withAttribute(slot("list"), MISSING_ATTRIBUTE).filter((n) => !n.hidden).map((n) => n.textContent);
    expect(missing()).toHaveLength(1);
    expect(missing()[0]).toContain("the feed closed");
    expect(liveWords()).toEqual([`Items: ${missing()[0]}`]);
    expect(components.filter((c) => c.block === "list").map((c) => c.unmounted)).toEqual([true]);
    // One failure is one problem: the state reports it, and the page does not report it again.
    expect(problems.map((p) => p.kind)).toEqual(["binding"]);
    feed.emit([{ id: "b" }]);
    await settle();
    expect(missing()).toEqual([]);
    expect(wordsOf(slot("list"))).toEqual(["Items", JSON.stringify({ rows: [{ id: "b" }] })]);
  });

  it("equals a page drawn from scratch with the same facts, after each sequence of changes (property)", async () => {
    const step = fc.oneof(
      fc.record({ kind: fc.constant("emit" as const), rows: fc.array(fc.record({ id: fc.constantFrom("a", "b") }), { maxLength: 2 }) }),
      fc.record({ kind: fc.constant("fail" as const), words: fc.constantFrom("closed", "slow") }),
      fc.record({ kind: fc.constant("filter" as const), value: fc.constantFrom("", "x", "y") }),
    );
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 8 }), async (steps) => {
        const feed = driven();
        const one = host(liveValue(), { adapters: { feed: feed.adapter } });
        let last: { readonly output?: unknown; readonly cause?: Error } = {};
        for (const s of steps) {
          if (s.kind === "filter") one.mounted().state.set("filter", s.value);
          else if (s.kind === "emit") feed.emit((last = { output: s.rows }).output);
          else feed.fail((last = { cause: new Error(s.words) }).cause);
        }
        await settle();
        const again = driven();
        const fresh = host(liveValue(), { adapters: { feed: again.adapter } });
        if (last.output !== undefined) again.emit(last.output);
        if (last.cause !== undefined) again.fail(last.cause);
        await settle();
        const drawn = ({ slot, mounted }: typeof one) => ["list", "note"].map((key) => [slot(key).hidden, slot(key).getAttribute("aria-busy"), wordsOf(slot(key))]).concat([[planPage(liveValue(), { catalog: HOST_CATALOG, ...mounted().state.facts(), state: {} }).map((p) => p.kind).join()]]);
        expect(drawn(one)).toEqual(drawn(fresh));
        one.mounted().unmount();
        fresh.mounted().unmount();
      }),
      { seed: seedOf("render-page/page"), numRuns: 60 },
    );
  });

  it("gives the link state to the host only when a field with keep link changes", async () => {
    const links: unknown[] = [];
    const { mounted, live } = host(filterValue(), { onLink: (link) => void links.push(link), link: { filter: "ban", found: [1] } });
    await mounted().ready;
    expect(mounted().state.values()).toEqual({ filter: "ban", found: [] });
    live("filter").input.emit("change", { text: "ap" });
    await settle();
    expect(links).toEqual([{ filter: "ap" }]);
  });
});

describe("the marks of a plan", () => {
  it("are text for each fact, and a hidden block has none", () => {
    const plan = { kind: "draw", block: "b", slot: [], view: "v", major: 1, module: { href: "/shared/v.js", export: "mount" }, version: "1.0.0", props: {} } as const;
    expect(planMarks(plan)).toEqual([]);
    expect(planMarks({ ...plan, reading: true, cut: { shown: 5 }, call: { busy: true } }).map((m) => m.kind)).toEqual(["reading", "cut", "busy"]);
    expect(planMarks({ ...plan, cut: { shown: 5 } })).toEqual([{ kind: "cut", words: "The block shows the first 5 rows." }]);
    expect(planMarks({ kind: "missing", block: "b", slot: [], missing: "no view", fallback: "none", call: { failed: "no route" } })).toEqual([{ kind: "failed", words: "The action failed: no route" }]);
    expect(planMarks({ kind: "hidden", block: "b", slot: [] })).toEqual([]);
  });
});

describe("the problems of a mounted page", () => {
  it("shows the reason and the table view for a view that the catalog lacks, and gives one problem", async () => {
    const page = liveValue();
    const feed = driven();
    const { mounted, slot, problems, liveWords } = host({ ...page, blocks: { ...page.blocks, list: { ...page.blocks["list"]!, view: "map.places" } } }, { adapters: { feed: feed.adapter }, table: "table.rows" });
    expect(await mounted().ready).toBe(false);
    // A reader finds the words of the first draw in the page, so the live region does not say them.
    expect(liveWords()).toEqual([]);
    feed.emit([{ id: "a" }]);
    await settle();
    feed.emit([{ id: "b" }]);
    const words = wordsOf(slot("list"));
    expect(words[1]).toMatch(/^This part is missing: the view map\.places/u);
    expect(words[2]).toBe(JSON.stringify({ rows: [{ id: "b" }] }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ kind: "view", block: "list", record: { attributes: { "error.type": "view", "page.block.id": "list" } } });
  });

  it("shows only the reason when the host has no table view", async () => {
    const page = filterValue();
    const { mounted, slot, components } = host({ ...page, blocks: { ...page.blocks, list: { view: "map.places", rows: { rows: [] } } } });
    expect(await mounted().ready).toBe(false);
    expect(components.some((c) => c.block === "list")).toBe(false);
    expect(wordsOf(slot("list"))).toHaveLength(1);
  });

  it("shows the table view of the option in a block whose module does not load, and the other blocks go on", async () => {
    const chart = HOST_CATALOG.map((r) => (r.id === "field.text" ? { ...r, module: { href: "/shared/broken.js", export: "mount" } } : r));
    const page = filterValue();
    const { mounted, slot, problems, live } = host({ ...page, blocks: { ...page.blocks, filter: { view: "field.text", rows: { rows: [{ id: "a" }] } } } }, { catalog: chart, table: "table.rows" });
    expect(await mounted().ready).toBe(false);
    expect(withAttribute(slot("filter"), FALLBACK_ATTRIBUTE)).toHaveLength(1);
    expect(live("list")).toBeDefined();
    expect(problems.map((p) => p.kind)).toEqual(["import"]);
  });

  it("draws nothing for a page that fails the check, and gives the pointers and one record", () => {
    const { document, result, calls } = host({ ...filterValue(), title: 3 });
    expect(result).toMatchObject({ tag: "err", error: { kind: "page", problems: [{ pointer: "/title" }], record: { format: "otel-ts.error/1" } } });
    expect([document.body.children, document.head.children, calls]).toEqual([[], [], []]);
  });

  it("draws nothing when the catalog lacks the table view of the option", () => {
    const { document, result } = host(filterValue(), { table: "table.none" });
    expect(result).toMatchObject({ tag: "err", error: { kind: "table" } });
    expect(document.body.children).toEqual([]);
  });

  it("starts no write of a page that skipped the write check", async () => {
    const page = filterValue();
    const { mounted, live, calls, problems } = host({ ...page, actions: [{ id: "save", label: "Save", on: { block: "filter", event: "change" }, command: { call: { type: "pages.save", value: {} } } }] });
    await mounted().ready;
    live("filter").input.emit("change", { text: "ap" });
    await settle();
    expect(calls.map((c) => c.procedure)).toEqual(["items.search"]);
    expect(problems.map((p) => p.kind)).toEqual(["refused"]);
  });
});

describe("the theme, the preload links and the end of a page", () => {
  /** A document whose page has the tokens of a theme. */
  const themed = (theme: Theme): FakeDocument => {
    const document = new FakeDocument();
    Object.entries(theme.tokens).forEach(([name, value]) => document.tokens.set(name, value));
    return document;
  };

  it("follows the theme of the document until the unmount, with one update of each component", async () => {
    const document = themed(LIGHT);
    const made = host(filterValue(), { theme: "follow" }, document);
    await made.mounted().ready;
    await made.mounted().state.settled();
    const { updates } = made.live("list");
    document.media.get(REDUCED_MOTION)!.change(true);
    expect(made.live("list").updates).toBe(updates + 1);
    made.mounted().unmount();
    expect([document.mutations.size, ...Array.from(document.media.values(), (m) => m.listeners.size)]).toEqual([0, 0, 0]);
  });

  it("draws nothing when the document lacks a token, and names the token", () => {
    const document = themed(LIGHT);
    document.tokens.delete("--ink");
    const { result } = host(filterValue(), { theme: "follow" }, document);
    expect(result).toMatchObject({ tag: "err", error: { kind: "theme" } });
    expect(result.tag === "err" && result.error.words).toContain("--ink");
    expect(document.body.children).toEqual([]);
  });

  it("gives a theme of the host to each component", async () => {
    const { mounted, live } = host(filterValue());
    await mounted().ready;
    const { updates } = live("filter");
    mounted().setTheme(DARK);
    expect(live("filter").updates).toBe(updates + 1);
  });

  it("adds one preload link for each module, but none for a host with its own load", () => {
    const load = () => new Promise<never>(() => undefined);
    const links = (options: Partial<MountPageOptions>): (string | null)[] => {
      const { document, mounted } = host(filterValue(), options);
      const hrefs = document.head.children.map((link) => link.getAttribute("href"));
      mounted().unmount();
      return hrefs;
    };
    expect(links({ modules: { load, base: "/site" }, preload: true })).toEqual(["/site/shared/field.js?v=1.0.0", "/site/shared/table.js?v=1.0.0"]);
    expect(links({ modules: { load } })).toEqual([]);
  });

  it("leaves no node and changes nothing after an unmount", async () => {
    const document = new FakeDocument();
    const before = countNodes(document.body);
    let answer: (rows: unknown) => void = () => undefined;
    const { mounted, components, problems } = host(filterValue(), { call: () => new Promise((done) => (answer = done)) }, document);
    await mounted().ready;
    const field = components.find((c) => c.block === "filter")!;
    mounted().unmount();
    mounted().unmount();
    answer([{ id: "late" }]);
    field.input.emit("change", { text: "ap" });
    await settle();
    expect(countNodes(document.body)).toBe(before);
    expect(components.every((c) => c.unmounted)).toBe(true);
    expect(problems).toEqual([]);
  });

  it("ends ready with false when the unmount comes first", async () => {
    const { mounted, components } = host(filterValue());
    mounted().unmount();
    expect(await mounted().ready).toBe(false);
    expect(components).toEqual([]);
  });
});

describe("the telemetry of a mounted page", () => {
  let capture: OwnSdkTelemetryCapture;
  let unregister: () => void;
  beforeEach(() => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    capture = captureTelemetry();
    unregister = capture.register();
  });
  afterEach(async () => {
    unregister();
    context.disable();
    await capture.shutdown();
  });
  /** This function gives the attributes of the points of a metric. A read takes the points, so a test reads one time. */
  const pointsOf = async (...names: string[]) => {
    const points = await capture.metricPoints();
    return names.map((name) => points.filter((p) => p.name === name).map((p) => p.attributes));
  };
  const durations = async () => (await pointsOf(PAGE_METRICS.mountDuration))[0];

  it("gives one span and one duration, and the first mounts and reads are its children", async () => {
    const { mounted } = host(filterValue());
    await mounted().state.settled();
    await mounted().ready;
    const spans = await capture.spans();
    const page = spans.filter((s) => s.name === PAGE_SPAN);
    expect(page.map((s) => s.attributes)).toEqual([{ [ATTR_PAGE_BLOCKS]: 3 }]);
    const { spanId } = page[0]!.spanContext();
    const children = spans.filter((s) => [MOUNT_SPAN, BINDING_SPAN].includes(s.name) && s.parentSpanContext?.spanId === spanId);
    expect(children.map((s) => s.name).toSorted()).toEqual([BINDING_SPAN, BINDING_SPAN, MOUNT_SPAN, MOUNT_SPAN, MOUNT_SPAN]);
    expect(await durations()).toEqual([{}]);
  });

  it("marks the span and the duration of a page that does not mount, with one record", async () => {
    const { result } = host({ ...filterValue(), title: 3 });
    const page = (await capture.spans()).find((s) => s.name === PAGE_SPAN)!;
    expect(page.status.code).toBe(SpanStatusCode.ERROR);
    expect(await pointsOf(PAGE_METRICS.mountDuration, PAGE_METRICS.problems)).toEqual([[{ "error.type": "page" }], [{ "error.type": "page" }]]);
    const logs = await capture.logRecords();
    expect(logs.map((l) => l.attributes["error.record.id"])).toEqual([result.tag === "err" ? result.error.record.id : ""]);
  });

  it("does not fail the span of a page with one missing view, and marks its duration", async () => {
    const page = filterValue();
    const { mounted, problems } = host({ ...page, blocks: { ...page.blocks, list: { view: "map.places" } } });
    await mounted().ready;
    const span = (await capture.spans()).find((s) => s.name === PAGE_SPAN)!;
    expect([span.status.code, span.attributes["error.type"]]).toEqual([SpanStatusCode.UNSET, "block"]);
    expect(problems[0]?.record.spanId).toBe(span.spanContext().spanId);
    expect(await durations()).toEqual([{ "error.type": "block" }]);
  });

  it("ends the span of a page that the host unmounts first, with no duration", async () => {
    const { mounted } = host(filterValue());
    mounted().unmount();
    await mounted().ready;
    const span = (await capture.spans()).find((s) => s.name === PAGE_SPAN)!;
    expect(span.attributes[ATTR_PAGE_CANCELLED]).toBe(true);
    expect(await durations()).toEqual([]);
  });
});
