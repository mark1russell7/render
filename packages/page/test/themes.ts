// The two themes of the fixture pages.

import { THEME_TOKENS, type Theme, type ThemeTokens } from "../src/runtime/contract.ts";

const tokensOf = (values: Readonly<Record<string, string>>): ThemeTokens =>
  Object.fromEntries(THEME_TOKENS.map((name) => [name, values[name] ?? (name.startsWith("--font") ? "sans-serif" : "#777777")])) as ThemeTokens;

/** The light theme. */
export const LIGHT: Theme = { scheme: "light", tokens: tokensOf({ "--bg": "#ffffff", "--ink": "#112233" }) };

/** The dark theme. */
export const DARK: Theme = { scheme: "dark", tokens: tokensOf({ "--bg": "#112233", "--ink": "#ffffff" }) };
