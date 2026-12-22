import { describe, expect, it } from "vitest";
import { attwArguments, commandLine } from "./check-packages.ts";

describe("commandLine", () => {
  it("quotes each argument, thus a path with a space stays one argument", () => {
    expect(commandLine("pnpm", ["pack", "--pack-destination", "/tmp/a b"])).toBe('pnpm "pack" "--pack-destination" "/tmp/a b"');
  });
});

describe("attwArguments", () => {
  it("excludes the styles entry of the viewer only", () => {
    expect(attwArguments("viewer", "v.tgz")).toEqual(["v.tgz", "--profile", "esm-only", "--exclude-entrypoints", "./styles.css"]);
    expect(attwArguments("dsl", "d.tgz")).toEqual(["d.tgz", "--profile", "esm-only"]);
  });
});
