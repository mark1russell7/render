import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const folder = join(root, ".github", "workflows");

/** This function gives the script files of the repository that a workflow starts with `node` or `tsx`. A comment starts none. */
const scriptsOf = (text: string): string[] =>
  text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .flatMap((line) => [...line.matchAll(/\b(?:node|tsx)\s+((?:packages|scripts)\/[\w./-]+\.[cm]?[jt]s)\b/gu)])
    .flatMap(([, file]) => (file === undefined ? [] : [file]));

describe("the workflow files", () => {
  it("start only scripts that exist", () => {
    const lost = readdirSync(folder)
      .filter((name) => /\.ya?ml$/u.test(name))
      .flatMap((name) => scriptsOf(readFileSync(join(folder, name), "utf8")).map((file) => `${name}: ${file}`))
      .filter((entry) => !existsSync(join(root, entry.slice(entry.indexOf(" ") + 1))));
    expect(lost).toEqual([]);
  });

  it("start the script that tells the search engines", () => {
    expect(scriptsOf(readFileSync(join(folder, "pages.yml"), "utf8"))).toContain("packages/site/scripts/indexnow.ts");
  });
});
