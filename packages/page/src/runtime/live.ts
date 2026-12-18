// The polite live region of a page. A live update of a block gives words to the region, and a screen reader says them
// when the reader stops. The region has a rate limit: it writes one text in each gap at most, and it keeps only the
// newest words of a gap. Thus a fast source does not fill the speech queue of the reader.

import { metrics, type Counter } from "@opentelemetry/api";
import { RUNTIME_SCOPE } from "./telemetry.ts";

/** The attribute of the element of the live region. */
export const LIVE_ATTRIBUTE = "data-page-live";

/** The names of the metrics of the live region. */
export const LIVE_METRICS = {
  /** The count of the words that a block gave, by the attribute `page.live.outcome`. */
  words: "page.live.words",
} as const;

/** The attribute of the end of the words: `said` at once, `waited` to the end of a gap, `replaced` by newer words, or `dropped` at a stop. */
export const ATTR_LIVE_OUTCOME = "page.live.outcome";

/** The end of some words in the live region. */
export type LiveOutcome = "said" | "waited" | "replaced" | "dropped";

/** This function makes the counter of the words from the global meter provider. */
const wordsCount = (): Counter =>
  metrics.getMeter(RUNTIME_SCOPE).createCounter(LIVE_METRICS.words, { description: "The words that the blocks of a page gave to the live region, by their end", unit: "{words}" });

/** The default gap between two texts of the live region, in milliseconds. */
export const LIVE_GAP_MS = 2000;

/**
 * The clock of a live region: the time in milliseconds, and a timer that a function stops. The `Clock` of
 * `@mark1russell7/algebra/clock` has this form, so a test gives its fake clock.
 */
export interface LiveClock {
  now(): number;
  after(ms: number, run: () => void): () => void;
}

/** The options of a live region. */
export interface LiveRegionOptions {
  /** The document of the page. The default is the global document. */
  readonly document?: Document;
  /** The element that gets the region. The default is the body of the document. */
  readonly parent?: Element;
  /** The least time between two texts, in milliseconds. The default is `LIVE_GAP_MS`. */
  readonly gapMs?: number;
  /** The clock of the rate limit. The default is `performance.now` and `setTimeout`. */
  readonly clock?: LiveClock;
}

/** The live region of one page. */
export interface LiveRegion {
  /** The element of the region. It has the role `status`, so the words are polite. */
  readonly element: HTMLElement;
  /**
   * This function gives words to the region. Within the gap after the last text, the words wait, and newer words replace
   * them. Empty words do nothing.
   */
  announce(words: string): void;
  /** This function stops the timer and removes the element. A later call of `announce` does nothing. */
  remove(): void;
}

/** The rate limit of a live region, with no DOM. */
export interface LiveGate {
  /** This function gives words. The gate writes them now, or at the end of the gap. */
  say(words: string): void;
  /** This function stops the timer. The waiting words are not written. */
  stop(): void;
}

const platformClock: LiveClock = {
  now: () => performance.now(),
  after(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

/**
 * This function makes the rate limit of a live region. It calls `write` one time in each gap at most. The words that
 * come within a gap wait, and only the newest words of the gap get written at its end.
 */
export function liveGate(write: (words: string) => void, gapMs: number = LIVE_GAP_MS, clock: LiveClock = platformClock): LiveGate {
  if (!Number.isFinite(gapMs) || gapMs < 0) throw new RangeError(`the gap of a live region must be a finite number of 0 or more, not ${gapMs}`);
  const words = wordsCount();
  const count = (outcome: LiveOutcome): void => words.add(1, { [ATTR_LIVE_OUTCOME]: outcome });
  let last: number | undefined;
  let waiting: string | undefined;
  let cancel: (() => void) | undefined;
  let stopped = false;

  const flush = (): void => {
    cancel = undefined;
    if (stopped || waiting === undefined) return;
    const text = waiting;
    waiting = undefined;
    last = clock.now();
    count("waited");
    write(text);
  };

  return {
    say(text) {
      if (stopped || text.trim() === "") return;
      const now = clock.now();
      if (cancel === undefined && (last === undefined || now - last >= gapMs)) {
        last = now;
        count("said");
        write(text);
        return;
      }
      if (waiting !== undefined) count("replaced");
      waiting = text;
      cancel ??= clock.after(Math.max(0, (last ?? now) + gapMs - now), flush);
    },
    stop() {
      if (!stopped && waiting !== undefined) count("dropped");
      stopped = true;
      waiting = undefined;
      cancel?.();
      cancel = undefined;
    },
  };
}

/** The style that hides the region from the eye but keeps it for a screen reader. */
const HIDDEN = "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;";

/**
 * This function adds the polite live region of a page. Make it when the page starts, before the first update, because a
 * screen reader says only the changes of a region that it already knows. One page has one region.
 */
export function liveRegion(options: LiveRegionOptions = {}): LiveRegion {
  const document = options.document ?? globalThis.document;
  const element = document.createElement("div");
  element.setAttribute(LIVE_ATTRIBUTE, "");
  element.setAttribute("role", "status");
  element.setAttribute("aria-live", "polite");
  element.setAttribute("aria-atomic", "true");
  // The style object is not a style attribute, so a strict content security policy allows it.
  element.style.cssText = HIDDEN;
  (options.parent ?? document.body).append(element);
  // A new text node is a change also for the same words, so the reader says a repeat.
  const gate = liveGate((words) => element.replaceChildren(document.createTextNode(words)), options.gapMs, options.clock);
  return {
    element,
    announce: (words) => gate.say(words),
    remove() {
      gate.stop();
      element.remove();
    },
  };
}
