// The theme of a page: the read of the tokens from the page, and the style sheet that gives them to each shadow root.

import { err, ok, type Result } from "@mark1russell7/optional";
import { THEME_TOKENS, type Theme, type ThemeToken, type ThemeTokens, type TokenName } from "./contract.ts";

/** The options of `readTheme`. */
export interface ReadThemeOptions {
  /** The name of the page for a token, for a site whose token file has other names. The default is the same name. */
  readonly from?: Readonly<Partial<Record<ThemeToken, TokenName>>>;
  /** More tokens of the page that the theme gets, with their own names. */
  readonly more?: readonly TokenName[];
}

/**
 * This function reads the theme of a page from the computed style of an element, for example the root of the document.
 * It gives the names that the page does not have as the error. A page with such a gap draws a component with no color.
 *
 * Read the theme after the style sheets of the page load. A module script can start before that, and then each token is
 * absent.
 *
 * The scheme comes from the property `color-scheme` of the element. When that property does not name exactly one
 * scheme, the scheme comes from the setting of the system.
 */
export function readTheme(element: Element, options: ReadThemeOptions = {}): Result<Theme, readonly TokenName[]> {
  const view = element.ownerDocument.defaultView;
  if (view === null) throw new TypeError("the document of the element has no window");
  const style = view.getComputedStyle(element);
  const tokens: Record<TokenName, string> = {};
  const absent: TokenName[] = [];
  const read = (name: TokenName, from: TokenName): void => {
    const value = style.getPropertyValue(from).trim();
    if (value === "") absent.push(from);
    else tokens[name] = value;
  };
  for (const name of THEME_TOKENS) read(name, options.from?.[name] ?? name);
  for (const name of options.more ?? []) read(name, name);
  if (absent.length > 0) return err(absent);
  const schemes = style.colorScheme.split(/\s+/u);
  const dark = schemes.includes("dark");
  const scheme = dark === schemes.includes("light") ? (view.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : dark ? "dark" : "light";
  return ok({ scheme, tokens: tokens as ThemeTokens });
}

/** This function tells if two themes give the same style. */
export function sameTheme(a: Theme, b: Theme): boolean {
  const names = Object.keys(a.tokens) as TokenName[];
  return a === b || (a.scheme === b.scheme && names.length === Object.keys(b.tokens).length && names.every((name) => a.tokens[name] === b.tokens[name]));
}

/**
 * This function writes a theme into the style sheet that all the shadow roots of a page share. Thus one write changes
 * the colors of each block. The style object takes each value, so a value cannot add a rule.
 */
export function paintTheme(sheet: CSSStyleSheet, theme: Theme): void {
  sheet.replaceSync(":host { display: block; }");
  const { style } = sheet.cssRules[0] as CSSStyleRule;
  style.setProperty("color-scheme", theme.scheme);
  for (const [name, value] of Object.entries(theme.tokens)) style.setProperty(name, value);
}
