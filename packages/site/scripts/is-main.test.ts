import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { isMain } from "./is-main.ts";

describe("isMain", () => {
  const self = pathToFileURL(import.meta.filename).href;
  it("is true when the second argument of the command line is the file of the module", () => {
    expect(isMain(self, ["node", import.meta.filename])).toBe(true);
  });
  it("is true when the program started through a link to the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "is-main-"));
    try {
      const link = join(dir, "link.ts");
      symlinkSync(import.meta.filename, link);
      expect(isMain(self, ["node", link])).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("is false for a module that another file imported, and for a missing file or argument", () => {
    expect(isMain(self, ["node", join(import.meta.dirname, "set-version.ts")])).toBe(false);
    expect(isMain(self, ["node", "/no/such/file.ts"])).toBe(false);
    expect(isMain(self, ["node"])).toBe(false);
  });
});
