import { ref } from "@mark1russell7/coeval";
import { describe, expect, it } from "vitest";
import { CATALOG, PROCEDURES, attackFixture, copyJson, samplePage, sampleValue, type Attack } from "../test/fixtures.ts";
import { pageProblems } from "./check.ts";
import type { PageValue, StoredPage } from "./format.ts";
import { actionsOn, callRefusal, checkWrite, hostProblems, procedureName, runAction, writeProblems, type HostFacts } from "./host.ts";

const HOST: HostFacts = { catalog: CATALOG, procedures: PROCEDURES };

/** This function gives the guest page of the fixture with one action of an attack. */
const guestPage = (attack: Attack): StoredPage => {
  const page = copyJson(attackFixture().page);
  return { ...page, value: { ...page.value, actions: [attack.action as never] } };
};

describe("the attack of a guest page that tries a write as the owner", () => {
  const fixture = attackFixture();

  it("has a page that passes the write check with no action", () => {
    expect(writeProblems(fixture.page, HOST)).toEqual([]);
    expect(fixture.attacks.length).toBeGreaterThanOrEqual(10);
  });

  for (const attack of fixture.attacks) {
    it(`fails closed at the write check: ${attack.name}`, () => {
      const page = guestPage(attack);
      const problems = writeProblems(page, HOST);
      expect(problems.map((p) => p.pointer)).toContain(attack.pointer);
      expect(checkWrite(page, HOST).tag).toBe("err");
      // The stage tells which check refuses the attack: the form check of any reader, or the host facts.
      expect(pageProblems(page).length > 0).toBe(attack.stage === "form");
    });

    it(`fails closed at the run of the action: ${attack.name}`, () => {
      const page = guestPage(attack);
      const run = runAction(page.value, "attack", { event: { id: "go", procedure: "pages.save" }, state: { target: 1 } }, PROCEDURES);
      expect(run.tag).toBe("err");
    });
  }
});

describe("the read rule", () => {
  it("opens only a read procedure with the flag for page actions", () => {
    expect(callRefusal("metrics.read", PROCEDURES)).toBeUndefined();
    expect(callRefusal("pages.save", PROCEDURES)).toContain("not a read procedure");
    expect(callRefusal("pages.publish", PROCEDURES)).toContain("not a read procedure");
    expect(callRefusal("users.list", PROCEDURES)).toContain("no flag for page actions");
    expect(callRefusal("access.grant", PROCEDURES)).toContain("has no procedure");
    expect(callRefusal(undefined, PROCEDURES)).toContain("names no procedure");
  });

  it("refuses each effect that is not read, also an effect that a later host adds", () => {
    const later = (): { effect: "read" | "write"; page: boolean } => ({ effect: "delete" as "write", page: true });
    expect(callRefusal("x", later)).toContain("not a read procedure");
  });

  it("gives the name of a procedure from the type of a call", () => {
    expect(procedureName("metrics.read")).toBe("metrics.read");
    expect(procedureName(["metrics", "read"])).toBe("metrics.read");
    expect(procedureName("ref")).toBeUndefined();
    expect(procedureName(ref("event"))).toBeUndefined();
    expect(procedureName(["metrics", ""])).toBeUndefined();
  });
});

describe("the write check against the host", () => {
  it("passes the sample page", () => {
    expect(writeProblems(samplePage(), HOST)).toEqual([]);
    expect(checkWrite(samplePage(), HOST).tag).toBe("ok");
  });

  it("gives the form problems first", () => {
    expect(writeProblems({ ...samplePage(), version: 0 }, HOST).map((p) => p.pointer)).toEqual(["/version"]);
  });

  it("refuses a view that the catalog lacks, a major it does not keep, and props that do not fit", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, unknown> };
    value.blocks["picker"] = { view: "map.places" };
    value.blocks["latency"] = { view: "chart.time-series", major: 0, bind: "latency" };
    value.blocks["note"] = { view: "text.note", props: { body: 3 } };
    expect(hostProblems(value as unknown as PageValue, HOST).map((p) => p.pointer)).toEqual(["/blocks/picker/view", "/blocks/latency/view", "/blocks/note/props/body"]);
  });

  it("uses the props schema of a kept major", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, unknown> };
    value.blocks["latency"] = { view: "chart.time-series", major: 1, bind: "latency", props: { legacy: true } };
    expect(hostProblems(value as unknown as PageValue, HOST)).toEqual([]);
  });

  it("refuses rows that do not fit the shapes of the view", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, unknown> };
    value.blocks["picker"] = { view: "table.rows", rows: { points: [] } };
    expect(hostProblems(value as unknown as PageValue, HOST).map((p) => p.pointer)[0]).toMatch(/^\/blocks\/picker\/rows/);
  });

  it("checks the plain data of a literal document, with the pointer in the stored page", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, unknown> };
    value.blocks["picker"] = { view: "table.rows", props: { axis: { type: "lit", value: { type: "time", value: 0 } } }, rows: { rows: [{ type: "lit", value: { type: "cpu", value: 3 } }] } };
    value.blocks["note"] = { view: "text.note", props: { type: "lit", value: { body: "x" } } };
    expect(writeProblems({ ...samplePage(), value }, HOST)).toEqual([]);
    value.blocks["note"] = { view: "text.note", props: { type: "lit", value: { body: 3 } } };
    value.blocks["picker"] = { view: "table.rows", rows: { rows: [{ id: "a" }, { type: "lit", value: 3 }] } };
    expect(hostProblems(value as unknown as PageValue, HOST).map((p) => p.pointer)).toEqual(["/blocks/picker/rows/rows/1/value", "/blocks/note/props/value/body"]);
  });

  it("refuses a binding whose shape the view does not accept, and an event that the view does not emit", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, unknown>; actions: { on: { event: string } }[] };
    value.blocks["errors"] = { view: "chart.time-series", bind: "errors" };
    (value.actions[0] as { on: { event: string } }).on.event = "zoom";
    expect(hostProblems(value as unknown as PageValue, HOST)).toEqual([
      { pointer: "/blocks/errors/bind", words: "the component chart.time-series does not accept the shape table: it accepts time-series" },
      { pointer: "/actions/0/on/event", words: "the block picker emits no event zoom: it emits pick" },
    ]);
  });

  it("refuses a bad props schema in the catalog", () => {
    const catalog = CATALOG.map((r) => (r.id === "text.note" ? { ...r, props: { type: "nope" } } : r));
    expect(hostProblems(sampleValue(), { ...HOST, catalog }).map((p) => p.words)).toEqual(["the catalog has a bad props schema for text.note"]);
  });
});

describe("the run of an action", () => {
  it("gives the call of a read procedure with its input", () => {
    const run = runAction(sampleValue(), "load", { event: { id: "api" }, state: { service: "api" } }, PROCEDURES);
    expect(run).toEqual({ tag: "ok", value: { kind: "call", action: "load", procedure: "metrics.read", input: { service: "api", window: { type: "hour", value: 1 } }, into: "detail" } });
  });

  it("gives the write of a state field, checked against its schema", () => {
    expect(runAction(sampleValue(), "pick", { event: { id: "web" } }, PROCEDURES)).toEqual({ tag: "ok", value: { kind: "set", action: "pick", field: "service", value: "web" } });
    expect(runAction(sampleValue(), "pick", { event: { id: 5 } }, PROCEDURES).tag).toBe("err");
    expect(runAction(sampleValue(), "pick", { event: {} }, PROCEDURES).tag).toBe("err");
  });

  it("writes the payload of the event when a set has no value", () => {
    const value = copyJson(sampleValue()) as unknown as { actions: { command: unknown }[] };
    (value.actions[0] as { command: unknown }).command = { set: "detail" };
    expect(runAction(value, "pick", { event: { id: "web" } }, PROCEDURES)).toEqual({ tag: "ok", value: { kind: "set", action: "pick", field: "detail", value: { id: "web" } } });
  });

  it("stops an unknown, a disabled and a bad action, and a reference to an absent value", () => {
    expect(runAction(sampleValue(), "none", {}, PROCEDURES).tag).toBe("err");
    const disabled = copyJson(sampleValue()) as unknown as { actions: Record<string, unknown>[] };
    (disabled.actions[1] as Record<string, unknown>)["disabled"] = true;
    expect(runAction(disabled, "load", { state: { service: "api" } }, PROCEDURES)).toEqual({ tag: "err", error: [{ pointer: "/actions/1/disabled", words: "the action load is disabled" }] });
    expect(runAction({}, "load", {}, PROCEDURES).tag).toBe("err");
    expect(runAction(sampleValue(), "load", { state: {} }, PROCEDURES)).toEqual({ tag: "err", error: [{ pointer: "/actions/1/command/call/value", words: "the value has no step service" }] });
  });

  it("gives the actions of an event of a block in the order of the page", () => {
    expect(actionsOn(sampleValue(), "picker", "pick")).toEqual(["pick", "load"]);
    expect(actionsOn(sampleValue(), "picker", "zoom")).toEqual([]);
  });
});
