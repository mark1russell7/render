import { decide } from "@mark1russell7/coeval/versions";
import { isRecord } from "@mark1russell7/coeval";
import { describe, expect, it } from "vitest";
import { samplePage } from "../test/fixtures.ts";
import type { PageChange } from "./changes.ts";
import { pageAlgebra } from "./changes.ts";
import type { StoredPage } from "./format.ts";
import { FORMAT_MIGRATIONS, readShipped, upgradeChanges, upgradeFormat, upgradeShipped, type FormatMigration } from "./upgrade.ts";

// A test-only format page/0: a name and a list of notes. The migration to page/1 gives a column of note blocks.
const FROM_0: FormatMigration = {
  from: "page/0",
  to: "page/1",
  value: (value) => {
    const old = value as { name: string; notes: string[] };
    const blocks = Object.fromEntries(old.notes.map((body, i) => [`n${i}`, { view: "text.note", props: { body } }]));
    return { title: old.name, layout: { column: old.notes.map((_b, i) => ({ block: `n${i}` })) }, blocks, bindings: {}, actions: [], state: {} };
  },
  change: (change) => (isRecord(change) && change["op"] === "rename" ? [{ op: "title.set", title: change["name"] }] : []),
};

const page0 = { format: "page/0", id: "old", version: 4, updated: "2026-01-01T00:00:00Z", workspace: "team-a", type: "page", value: { name: "Old notes", notes: ["one", "two"] } };

describe("the path from one format to the next", () => {
  it("has no migration in page/1, the first format", () => {
    expect(FORMAT_MIGRATIONS).toEqual([]);
    expect(upgradeFormat(samplePage())).toEqual({ tag: "ok", value: samplePage() });
  });

  it("moves a page of an older format and keeps its store keys and its version", () => {
    const result = upgradeFormat(page0, { migrations: [FROM_0] });
    expect(result.tag).toBe("ok");
    if (result.tag !== "ok") return;
    expect(result.value).toMatchObject({ format: "page/1", id: "old", version: 4, workspace: "team-a" });
    expect(result.value.value.title).toBe("Old notes");
    expect(Object.keys(result.value.value.blocks)).toEqual(["n0", "n1"]);
  });

  it("moves the changes of each version document with the same chain", () => {
    expect(upgradeChanges([{ op: "rename", name: "New" }, { op: "gone" }], "page/0", { migrations: [FROM_0] })).toEqual({ tag: "ok", value: [{ op: "title.set", title: "New" }] });
    expect(upgradeChanges([], "page/1")).toEqual({ tag: "ok", value: [] });
    expect(upgradeChanges([], "page/0").tag).toBe("err");
  });

  it("refuses a newer format, a format with no migration, a loop and a page that is not a record", () => {
    expect(upgradeFormat({ ...page0, format: "page/2" })).toEqual({ tag: "err", error: [{ pointer: "/format", words: "this reader knows page/1, and the page has the newer format page/2" }] });
    expect(upgradeFormat(page0)).toEqual({ tag: "err", error: [{ pointer: "/format", words: "no migration goes from the format page/0 to page/1" }] });
    const loop: FormatMigration[] = [
      { ...FROM_0, from: "page/0", to: "draft" },
      { ...FROM_0, from: "draft", to: "page/0" },
    ];
    expect(upgradeFormat(page0, { migrations: loop }).tag).toBe("err");
    expect(upgradeFormat(3).tag).toBe("err");
  });

  it("checks the result of the migration", () => {
    const bad: FormatMigration = { ...FROM_0, value: () => ({ title: 1 }) };
    expect(upgradeFormat(page0, { migrations: [bad] }).tag).toBe("err");
  });
});

describe("the upgrade of a shipped page", () => {
  const shipped: StoredPage = { ...samplePage(), edition: 1 };
  const AT = "2026-12-12T02:00:00Z";
  const upgrade = { edition: 2, base: 1, changes: [{ op: "title.set", title: "Service metrics, edition 2" }] as PageChange[] };

  it("reads the file of a shipped page", () => {
    expect(readShipped(shipped).tag).toBe("ok");
    expect(readShipped(samplePage())).toEqual({ tag: "err", error: [{ pointer: "/edition", words: "expected the edition of the shipped copy" }] });
    expect(readShipped({ ...shipped, version: 2 }).tag).toBe("err");
    expect(readShipped({}).tag).toBe("err");
  });

  it("applies a new edition to a page that nobody changed", () => {
    const result = upgradeShipped(shipped, upgrade, AT);
    expect(result).toEqual({ tag: "ok", value: { kind: "applied", page: { ...shipped, version: 2, updated: AT, edition: 2, value: { ...shipped.value, title: "Service metrics, edition 2" } } } });
  });

  it("keeps a page that has the edition or a newer one", () => {
    expect(upgradeShipped({ ...shipped, edition: 2 }, upgrade, AT)).toEqual({ tag: "ok", value: { kind: "current", page: { ...shipped, edition: 2 } } });
  });

  it("makes a proposal when a person changed the page after the base, so no edit is lost", () => {
    const edited: StoredPage = { ...shipped, version: 3, value: { ...shipped.value, title: "Our metrics" } };
    const result = upgradeShipped(edited, upgrade, AT);
    expect(result).toEqual({ tag: "ok", value: { kind: "proposal", conflict: { code: "CONFLICT", read: 1, head: 3 }, edition: 2, base: 1, changes: upgrade.changes } });
    const dropped = decide(pageAlgebra, { version: edited.version, doc: edited.value }, { base: upgrade.base, changes: upgrade.changes }, []);
    expect(dropped.tag === "ok" && dropped.value.doc.title).toBe("Our metrics");
  });

  it("refuses a page with no edition, a bad edition and changes that do not fit", () => {
    expect(upgradeShipped(samplePage(), upgrade, AT).tag).toBe("err");
    expect(upgradeShipped(shipped, { ...upgrade, edition: 0 }, AT).tag).toBe("err");
    expect(upgradeShipped(shipped, { ...upgrade, changes: [{ op: "block.remove", key: "none" }] }, AT).tag).toBe("err");
  });
});
