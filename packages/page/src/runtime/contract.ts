// The mount contract: the types between the runtime of a page and the module of a component. A module exports one
// function of the type `Mount`. It uses no framework of the page, so one module draws on each page that has the runtime.

import type { LivePriority } from "./live.ts";

/**
 * The names of the tokens that each theme has. A component uses these names only, so it draws on each page. The names
 * are the custom properties of the token file of a site. A site with other names maps them in `readTheme`.
 */
export const THEME_TOKENS = [
  "--bg",
  "--panel",
  "--soft",
  "--line",
  "--ink",
  "--muted",
  "--faint",
  "--accent",
  "--accent-soft",
  "--on-accent",
  "--series-1",
  "--series-2",
  "--series-3",
  "--series-4",
  "--font-body",
  "--font-mono",
] as const;

/** The name of a token that each theme has. */
export type ThemeToken = (typeof THEME_TOKENS)[number];

/** The name of a custom property of CSS. */
export type TokenName = `--${string}`;

/** The values of the tokens of a theme, by the name of the custom property. A host can add tokens of its own. */
export type ThemeTokens = Readonly<Record<ThemeToken, string>> & Readonly<Record<TokenName, string>>;

/** The theme of a page: the color scheme, the values of the tokens in that scheme, and the motion setting. */
export interface Theme {
  readonly scheme: "light" | "dark";
  readonly tokens: ThemeTokens;
  /**
   * The motion setting of the reader. With `reduce`, a component shows each end state at once: no count-up, no
   * transition and no animation. The runtime stops each CSS animation and transition of a block under this setting.
   * The default is `full`.
   */
  readonly motion?: "full" | "reduce";
}

/** The facts that a component draws. Each update has all of them. */
export interface ViewInput<Props = unknown, Data = unknown> {
  /** The props of the block. They passed the schema of the component record. */
  readonly props: Props;
  /** The data of the block. A block with no data, or with a binding that has no result yet, has no such field. */
  readonly data?: Data;
  /**
   * The theme of the page. The root has each token as a custom property already, so the style of a module uses
   * `var(--ink)`. A module that draws on a canvas reads the values here.
   */
  readonly theme: Theme;
}

/** The input of a mount: the first facts, and the two functions of the runtime. They work until the unmount. */
export interface MountInput<Props = unknown, Data = unknown> extends ViewInput<Props, Data> {
  /**
   * The id of the node: the id of the page and the key of the block. The mount and each update run in a context with this
   * id (`page.node.id`). A component gives it to a span or a log record that it starts later, for example in a timer.
   */
  readonly node?: string;
  /**
   * This function sends an event of the component record to the page. After the unmount, it does nothing. Each event
   * must have a keyboard path. Send it from a button, a link or a form control. Another element needs a role, a tab stop
   * and a key handler.
   */
  readonly emit: (event: string, payload?: unknown) => void;
  /**
   * This function gives words about a live update to the polite live region of the page, for a screen reader. The region
   * has a rate limit, so the newest words win. Give the priority `error` to the words of an error, so a routine word does
   * not replace them. A page with no region ignores the words. After the unmount, it does nothing.
   */
  readonly announce: (words: string, priority?: LivePriority) => void;
  /**
   * This function adds a style to the root. The blocks of a page share one style sheet for each text. A second call
   * with the same text does nothing. Give it a constant text: a value that changes goes into a custom property.
   */
  readonly addStyle: (css: string) => void;
}

/** The component of one block after its mount. */
export interface Mounted<Props = unknown, Data = unknown> {
  /** This function draws new facts: new props, new data or a new theme. It keeps the component and its state. */
  update(input: ViewInput<Props, Data>): void;
  /** This function stops the component: its timers, its observers and each listener outside the root. */
  unmount(): void;
}

/**
 * The function that a module exports for a component. The runtime makes the shadow root and gives it to the module. The
 * module adds nodes only to that root. The function draws at once: it is not an async function.
 */
export type Mount<Props = unknown, Data = unknown> = (root: ShadowRoot, input: MountInput<Props, Data>) => Mounted<Props, Data>;
