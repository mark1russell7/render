import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ICONS, iconHtml } from "./brand-images.ts";

describe("iconHtml", () => {
  it("sizes the mark to the inner part of the icon and replaces the fixed size of the svg", () => {
    const html = iconHtml('<svg width="32" height="32"></svg>', 512, 0.6);
    expect(html).toContain("width:512px;height:512px");
    expect(html).toContain('<div style="width:307px;height:307px">');
    expect(html).toContain('<svg width="100%" height="100%">');
  });
  it("works with the real mark of the site", () => {
    const mark = readFileSync(join(import.meta.dirname, "..", "src", "assets", "mark.svg"), "utf8");
    expect(iconHtml(mark, 180, 0.78)).toContain('width="100%" height="100%"');
  });
});

describe("ICONS", () => {
  it("keeps the maskable icon inside the safe zone of 60 percent", () => {
    const maskable = ICONS.find((i) => i.name.includes("maskable"));
    expect(maskable?.inner).toBe(0.6);
    expect(new Set(ICONS.map((i) => i.name)).size).toBe(ICONS.length);
  });
});
