import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLISHED_PACKAGES } from "./packages.ts";

const root = resolve(import.meta.dirname, "..");

describe("PUBLISHED_PACKAGES", () => {
  it("names each public package of the workspace, and only those", () => {
    const publicOnes = readdirSync(join(root, "packages"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .filter((d) => {
        const pkg = JSON.parse(readFileSync(join(root, "packages", d.name, "package.json"), "utf8")) as { private?: boolean };
        return pkg.private !== true;
      })
      .map((d) => d.name);
    expect(PUBLISHED_PACKAGES.toSorted()).toEqual(publicOnes.toSorted());
  });
});
