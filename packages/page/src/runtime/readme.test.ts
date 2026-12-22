// The examples of the README that have a typed copy. `pnpm typecheck` compiles each copy, and this test holds the
// README equal to the copy. Thus an example that does not type-check cannot stay in the README.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const text = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");

/** This function gives the first `ts` block under a heading of the README. */
const example = (heading: string): string | undefined => new RegExp(`\n## ${heading}\n\n\`\`\`ts\n([\\s\\S]*?)\n\`\`\``, "u").exec(text("../../README.md"))?.[1];

/** This function gives the lines of a typed copy between its two marks. */
const copy = (file: string): string | undefined => /\n\/\/ readme: start\n([\s\S]*?)\n\/\/ readme: end\n/u.exec(text(`../../test/readme/${file}`))?.[1];

describe("the examples of the README", () => {
  it.each([
    ["The page", "page.ts"],
    ["The fast start", "start.ts"],
    ["The mount", "mount.ts"],
    ["The components of a catalog", "component.ts"],
    ["The telemetry of a block", "inspect.ts"],
    ["Accessibility", "accessibility.ts"],
  ])("has under %s the code of the typed copy %s", (heading, file) => {
    expect(copy(file)).toBeDefined();
    expect(example(heading)).toBe(copy(file));
  });
});
