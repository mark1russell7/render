import { describe, expect, it } from "vitest";
import { isOk } from "@mark1russell7/optional";
import {
  DEFAULT_SETTINGS,
  HIERARCHY_MODES,
  POOL_STYLES,
  isHierarchyMode,
  isPoolStyle,
  parseSettings,
  settingsOf,
} from "./settings.ts";

describe("the settings of a context pool", () => {
  it("has the three styles and the two hierarchy modes, with the watch and the spiral as defaults", () => {
    expect(POOL_STYLES).toEqual(["watch", "bar", "standard", "pill"]);
    expect(HIERARCHY_MODES).toEqual(["spiral", "line"]);
    expect(DEFAULT_SETTINGS).toEqual({ style: "watch", hierarchy: "spiral" });
  });

  it("parses each style and mode, and gives the default to an absent field", () => {
    for (const style of POOL_STYLES) {
      for (const hierarchy of HIERARCHY_MODES) {
        expect(parseSettings({ style, hierarchy })).toEqual({ tag: "ok", value: { style, hierarchy } });
      }
    }
    expect(parseSettings({})).toEqual({ tag: "ok", value: DEFAULT_SETTINGS });
    expect(parseSettings(undefined)).toEqual({ tag: "ok", value: DEFAULT_SETTINGS });
    expect(parseSettings(null)).toEqual({ tag: "ok", value: DEFAULT_SETTINGS });
    expect(parseSettings({ style: "bar" })).toEqual({ tag: "ok", value: { style: "bar", hierarchy: "spiral" } });
    expect(parseSettings({ hierarchy: "line", other: 1 })).toEqual({ tag: "ok", value: { style: "watch", hierarchy: "line" } });
  });

  it("refuses an unknown value with the path of the field", () => {
    expect(parseSettings({ style: "dial" })).toMatchObject({ tag: "err", error: { path: ["style"] } });
    expect(parseSettings({ style: "bar", hierarchy: "tree" })).toMatchObject({ tag: "err", error: { path: ["hierarchy"] } });
    expect(isOk(parseSettings("watch"))).toBe(false);
    expect(isOk(parseSettings([]))).toBe(false);
    expect(isOk(parseSettings({ style: 3 }))).toBe(false);
  });

  it("reads a stored record and never fails: a bad field gets its default", () => {
    expect(settingsOf(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(settingsOf({ style: "bar" })).toEqual({ style: "bar", hierarchy: "spiral" });
    expect(settingsOf({ style: "standard", hierarchy: "line" })).toEqual({ style: "standard", hierarchy: "line" });
    expect(settingsOf({ style: "pill" })).toEqual({ style: "pill", hierarchy: "spiral" });
    expect(settingsOf({ style: "dial", hierarchy: 7 })).toEqual(DEFAULT_SETTINGS);
    expect(settingsOf("bar")).toEqual(DEFAULT_SETTINGS);
    expect(settingsOf(Object.create({ style: "bar" }))).toEqual(DEFAULT_SETTINGS);
  });

  it("tells a style and a mode from other values", () => {
    expect(isPoolStyle("watch")).toBe(true);
    expect(isPoolStyle("spiral")).toBe(false);
    expect(isHierarchyMode("line")).toBe(true);
    expect(isHierarchyMode(undefined)).toBe(false);
  });
});
