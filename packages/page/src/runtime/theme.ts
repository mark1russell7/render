// The theme of a page: the read of the tokens from the page, and the style sheet that gives them to each shadow root.

import { err, ok, type Result } from "@mark1russell7/optional";
import { THEME_TOKENS, type Theme, type ThemeToken, type ThemeTokens, type TokenName } from "./contract.ts";

/** The media query of the reduced motion setting. A host listens to it, and it sets a new theme at each change. */
export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * The media query of the color setting of the system. A change of it starts a new read of the page, because the token file
 * of the page can have other values then. The runtime does not read its value.
 */
const SYSTEM_COLORS = "(prefers-color-scheme: light)";

/** The rule that stops the CSS motion in a root. Each animation and each transition goes to its end state at once. */
const MOTION_STOP =
  "*, *::before, *::after { animation-duration: 0.001ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; transition-delay: 0s !important; scroll-behavior: auto !important; }";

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
 * The scheme comes from the page, not from the setting of the system. It is the property `color-scheme` of the element.
 * When that property does not name exactly one scheme, the tokens give it. The scheme is then `dark` when the
 * background `--bg` is darker than the text `--ink`. The motion comes from the setting of the system.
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
  const scheme = (dark === schemes.includes("light") ? darkTokens(element, view, tokens) : dark) ? "dark" : "light";
  const reduce = view.matchMedia(REDUCED_MOTION).matches;
  return ok({ scheme, tokens: tokens as ThemeTokens, ...(reduce ? { motion: "reduce" as const } : {}) });
}

/**
 * This function tells if the background of the tokens is darker than their text. The browser gives the two lightness values,
 * so a token can have each form of a CSS color. It gives false when the browser cannot read one of the two as a color.
 */
function darkTokens(element: Element, view: Window, tokens: Readonly<Record<TokenName, string>>): boolean {
  // A hidden element in the page has the computed colors. It goes away before the browser draws.
  const probe = element.ownerDocument.createElement("i");
  probe.style.setProperty("display", "none");
  probe.style.setProperty("forced-color-adjust", "none");
  element.append(probe);
  const lightness = (name: TokenName): number => {
    probe.style.setProperty("color", "transparent");
    probe.style.setProperty("color", `oklch(from ${tokens[name]} l 0 0)`);
    return Number(/^oklch\(([\d.e-]+)/u.exec(view.getComputedStyle(probe).color)?.[1] ?? Number.NaN);
  };
  const dark = lightness("--bg") < lightness("--ink");
  probe.remove();
  return dark;
}

/** A theme that follows the page, from `followTheme`. */
export interface FollowedTheme {
  /** The theme at the start of the follow. */
  readonly theme: Theme;
  /** This function stops the follow: it removes each listener. */
  stop(): void;
}

/** The attributes of an element that change the theme of a page: the choice of the reader is one of them. */
const THEME_ATTRIBUTES = ["class", "data-theme", "style"];

/**
 * This function reads the theme of a page, and it gives each change of the theme to `onTheme`. A change comes from the
 * attributes `class`, `data-theme` and `style` of the element. A change of the color setting or the reduced motion
 * setting of the system also starts a read of the page. A change that gives the same values, or a page that then lacks a token, gives no call.
 *
 * As with `readTheme`, the error is the names that the page does not have.
 */
export function followTheme(element: Element, onTheme: (theme: Theme) => void, options: ReadThemeOptions = {}): Result<FollowedTheme, readonly TokenName[]> {
  const first = readTheme(element, options);
  if (first.tag === "err") return first;
  // `readTheme` refuses an element with no window.
  const view = element.ownerDocument.defaultView as NonNullable<Document["defaultView"]>;
  let last = first.value;
  const read = (): void => {
    const next = readTheme(element, options);
    if (next.tag === "err" || sameTheme(last, next.value)) return;
    last = next.value;
    onTheme(last);
  };
  const observer = new view.MutationObserver(read);
  observer.observe(element, { attributes: true, attributeFilter: THEME_ATTRIBUTES });
  const settings = [SYSTEM_COLORS, REDUCED_MOTION].map((query) => view.matchMedia(query));
  for (const setting of settings) setting.addEventListener("change", read);
  return ok({
    theme: last,
    stop() {
      observer.disconnect();
      for (const setting of settings) setting.removeEventListener("change", read);
    },
  });
}

/** This function tells if two themes give the same style. */
export function sameTheme(a: Theme, b: Theme): boolean {
  const names = Object.keys(a.tokens) as TokenName[];
  return a === b || (a.scheme === b.scheme && (a.motion ?? "full") === (b.motion ?? "full") && names.length === Object.keys(b.tokens).length && names.every((name) => a.tokens[name] === b.tokens[name]));
}

/**
 * This function writes a theme into the style sheet that all the shadow roots of a page share. Thus one write changes
 * the colors of each block. The style object takes each value, so a value cannot add a rule. The sheet also stops the
 * CSS motion of each block under the reduced motion setting of the system or of the theme.
 */
export function paintTheme(sheet: CSSStyleSheet, theme: Theme): void {
  sheet.replaceSync(`:host { display: block; } ${theme.motion === "reduce" ? MOTION_STOP : `@media ${REDUCED_MOTION} { ${MOTION_STOP} }`}`);
  const { style } = sheet.cssRules[0] as CSSStyleRule;
  style.setProperty("color-scheme", theme.scheme);
  for (const [name, value] of Object.entries(theme.tokens)) style.setProperty(name, value);
}
