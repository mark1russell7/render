// The size gate of the load of a page. The load gate in a browser runs in CI only. This test builds the same page and
// holds the two causes of its time: the code before the first read, and the code of the runtime.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, type Rolldown } from "vite";
import { beforeAll, describe, expect, it } from "vitest";

const file = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url));

/** The names of the evaluator of coeval. A page of page/1 evaluates no formula, so its runtime has none of them. */
const EVALUATOR = ["formulaEvaluators", "formulaKinds", "prepare", "planner", "refsOf", "check"];

/** This function gives the name in the code for each export of a file. A shared file of coeval exports short names, for example `check as t`. */
const codeNames = (id: string): ReadonlyMap<string, string> => {
  const parts = [...readFileSync(id, "utf8").matchAll(/^export \{([^}]*)\}/gmu)].flatMap(([, list]) => (list ?? "").split(","));
  return new Map(
    parts.map((part) => {
      const [name = "", alias = name] = part.trim().split(" as ");
      return [alias, name.replace(/\$\d+$/u, "")];
    }),
  );
};

/** This function gives the names in the code of the exports of coeval that are in the chunks. */
const kernelNames = (chunks: readonly Rolldown.OutputChunk[]): string[] =>
  chunks
    .flatMap((c) => Object.entries(c.modules))
    .filter(([id]) => id.includes("coeval"))
    .flatMap(([id, m]) => {
      const names = codeNames(id);
      return m.renderedExports.map((name) => names.get(name) ?? name);
    });

describe("the files of a page document", () => {
  let chunks: Rolldown.OutputChunk[] = [];
  beforeAll(async () => {
    const made = await build({ configFile: file("vite.load.config.ts"), mode: "document", logLevel: "silent", build: { write: false } });
    if (!("output" in made)) throw new Error("expected one output of the build");
    chunks = made.output.filter((o) => o.type === "chunk");
  }, 60_000);

  const named = (name: string): Rolldown.OutputChunk | undefined => chunks.find((c) => c.fileName === name);
  const size = (list: readonly Rolldown.OutputChunk[]): number => list.reduce((sum, c) => sum + gzipSync(c.code).length, 0);
  /** The files that the first script needs before it runs. */
  const first = (): Rolldown.OutputChunk[] => {
    const out = new Set<Rolldown.OutputChunk>();
    const add = (chunk: Rolldown.OutputChunk | undefined): void => {
      if (chunk === undefined || out.has(chunk)) return;
      out.add(chunk);
      for (const name of chunk.imports) add(named(name));
    };
    add(chunks.find((c) => c.isEntry));
    return [...out];
  };

  it("have at most 15 kB of compressed code before the first read, and the runtime is not in it", () => {
    expect(size(first())).toBeGreaterThan(5_000);
    expect(size(first())).toBeLessThan(15_000);
    expect(first().flatMap((c) => Object.keys(c.modules)).filter((id) => id.endsWith("/runtime/page.ts"))).toEqual([]);
    expect(first().flatMap((c) => c.dynamicImports)).toHaveLength(1);
  });

  it("have at most 48 kB of compressed code in total, with no evaluator", () => {
    expect(size(chunks)).toBeLessThan(48_000);
    const kernel = kernelNames(chunks);
    expect(kernel).toContain("isEnvelope");
    expect(kernel.filter((name) => EVALUATOR.includes(name))).toEqual([]);
  });
});
