import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkVersions, isVersion, main, parseArguments, setVersions } from "./set-version.ts";

let root = "";
const PKGS = ["a", "b"] as const;
const manifest = (name: string, version: string): string =>
  `{\n  "name": "@scope/${name}",\n  "version": "${version}",\n  "dependencies": { "x": "^1.0.0" }\n}\n`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "set-version-"));
  for (const name of PKGS) {
    mkdirSync(join(root, "packages", name), { recursive: true });
    writeFileSync(join(root, "packages", name, "package.json"), manifest(name, "0.1.0"));
  }
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("parseArguments", () => {
  it("reads the flag and the version in any order", () => {
    expect(parseArguments(["--check", "1.2.3"])).toEqual({ check: true, version: "1.2.3" });
    expect(parseArguments(["1.2.3"])).toEqual({ check: false, version: "1.2.3" });
    expect(parseArguments([])).toEqual({ check: false, version: undefined });
  });
});

describe("isVersion", () => {
  it("accepts a version with an optional pre-release part and refuses other text", () => {
    expect(isVersion("0.2.0")).toBe(true);
    expect(isVersion("1.2.3-rc.1")).toBe(true);
    expect(isVersion("1.2")).toBe(false);
    expect(isVersion("v1.2.3")).toBe(false);
    expect(isVersion(undefined)).toBe(false);
  });
});

describe("setVersions and checkVersions", () => {
  it("changes only the version field and keeps the rest of the file", () => {
    const lines = setVersions(root, "0.2.0", PKGS);
    expect(lines).toEqual(["@scope/a: 0.2.0", "@scope/b: 0.2.0"]);
    expect(readFileSync(join(root, "packages", "a", "package.json"), "utf8")).toBe(manifest("a", "0.2.0"));
  });
  it("reports each package that has another version, and none after a set", () => {
    writeFileSync(join(root, "packages", "b", "package.json"), manifest("b", "0.3.0"));
    expect(checkVersions(root, "0.1.0", PKGS)).toEqual(["@scope/b has the version 0.3.0, not 0.1.0"]);
    setVersions(root, "0.4.0", PKGS);
    expect(checkVersions(root, "0.4.0", PKGS)).toEqual([]);
  });
  it("reports a package with no version field", () => {
    writeFileSync(join(root, "packages", "a", "package.json"), '{ "name": "@scope/a" }');
    expect(checkVersions(root, "0.1.0", PKGS)).toEqual(["@scope/a has the version (none), not 0.1.0"]);
  });
});

describe("main", () => {
  it("refuses a missing or bad version with exit code 1", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(main([], root)).toBe(1);
    expect(main(["--check", "bad"], root)).toBe(1);
    expect(error).toHaveBeenCalledTimes(2);
  });
});
