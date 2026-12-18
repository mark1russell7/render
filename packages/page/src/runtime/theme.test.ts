import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { seedOf } from "@mark1russell7/rigor-generators";
import { DARK, LIGHT } from "../../test/themes.ts";
import { THEME_TOKENS, type Theme } from "./contract.ts";
import { readTheme, REDUCED_MOTION, sameTheme } from "./theme.ts";

/** An element whose computed style has these values. */
const element = (values: Readonly<Record<string, string>>, colorScheme: string, systemDark = false, reduceMotion = false): Element => {
  const view = {
    getComputedStyle: () => ({ colorScheme, getPropertyValue: (name: string) => values[name] ?? "" }),
    matchMedia: (query: string) => ({ matches: query === REDUCED_MOTION ? reduceMotion : systemDark }),
  };
  return { ownerDocument: { defaultView: view } } as unknown as Element;
};

describe("the read of the theme of a page", () => {
  it("gives each token of the contract with no spaces around its value", () => {
    const padded = Object.fromEntries(Object.entries(DARK.tokens).map(([name, value]) => [name, ` ${value} `]));
    expect(readTheme(element({ ...padded, "--own": "1px" }, "dark"))).toEqual({ tag: "ok", value: DARK });
  });

  it.each([
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["only dark", false, "dark"],
    ["normal", true, "dark"],
    ["normal", false, "light"],
    ["light dark", true, "dark"],
    ["light dark", false, "light"],
  ])("reads the scheme %s with the system setting dark = %s as %s", (colorScheme, systemDark, scheme) => {
    expect(readTheme(element(LIGHT.tokens, colorScheme, systemDark))).toMatchObject({ tag: "ok", value: { scheme } });
  });

  it("reads the reduced motion setting of the system, and gives no motion field without it", () => {
    expect(readTheme(element(LIGHT.tokens, "light", false, true))).toEqual({ tag: "ok", value: { ...LIGHT, motion: "reduce" } });
    expect(readTheme(element(LIGHT.tokens, "light", true, false))).toEqual({ tag: "ok", value: LIGHT });
  });

  it("maps the names of another token file, and adds more tokens of the page", () => {
    const { "--ink": ink, ...rest } = LIGHT.tokens;
    const page = element({ ...rest, "--color-ink": ink, "--own": "1px" }, "light");
    expect(readTheme(page, { from: { "--ink": "--color-ink" }, more: ["--own"] })).toEqual({ tag: "ok", value: { scheme: "light", tokens: { ...LIGHT.tokens, "--own": "1px" } } });
  });

  it("gives the names that the page does not have", () => {
    const { "--ink": _ink, "--font-body": _font, ...rest } = LIGHT.tokens;
    expect(readTheme(element(rest, "light"), { more: ["--own"] })).toEqual({ tag: "err", error: ["--ink", "--font-body", "--own"] });
  });

  it("refuses an element with no window", () => {
    expect(() => readTheme({ ownerDocument: { defaultView: null } } as unknown as Element)).toThrow("no window");
  });
});

describe("the comparison of two themes", () => {
  it("is false for another motion setting, and the motion full is the same as no motion", () => {
    expect(sameTheme(LIGHT, { ...LIGHT, motion: "reduce" })).toBe(false);
    expect(sameTheme(LIGHT, { ...LIGHT, motion: "full" })).toBe(true);
  });

  it("is true only for the same scheme and the same tokens", () => {
    const theme = fc.record({ scheme: fc.constantFrom("light", "dark"), name: fc.constantFrom(...THEME_TOKENS, "--own" as const), value: fc.constantFrom("#000", "#fff") });
    const made = ({ scheme, name, value }: { scheme: "light" | "dark"; name: `--${string}`; value: string }): Theme => ({ scheme, tokens: { ...LIGHT.tokens, [name]: value } });
    const text = ({ scheme, tokens }: Theme): string => JSON.stringify([scheme, Object.entries(tokens).toSorted(([a], [b]) => (a < b ? -1 : 1))]);
    fc.assert(
      fc.property(theme, theme, (a, b) => {
        expect(sameTheme(made(a), made(b))).toBe(text(made(a)) === text(made(b)));
      }),
      { seed: seedOf("render-page: same theme") },
    );
  });
});
