// The polite live region of a page. A live update of a block gives words to the region, and a screen reader says them
// when the reader stops. The region has a rate limit: it writes one text in each gap at most, and it keeps only the
// newest words of a gap for each priority. Thus a fast source does not fill the speech queue of the reader. The words of
// an error have their own place, so a routine word does not replace them.

import { throttle, type ThrottleOutcome } from "@mark1russell7/service/throttle";
import { metrics, type Counter } from "@opentelemetry/api";
import { RUNTIME_SCOPE } from "./telemetry.ts";

/** The attribute of the element of the live region. */
export const LIVE_ATTRIBUTE = "data-page-live";

/** The names of the metrics of the live region. */
export const LIVE_METRICS = {
  /** The count of the announcements of the blocks, by the attribute `page.live.outcome`. */
  words: "page.live.words",
} as const;

/**
 * The attribute of the end of an announcement. The values are `said` at once, `waited` to the end of a gap, `replaced` by
 * newer words, and `dropped` at a stop.
 */
export const ATTR_LIVE_OUTCOME = "page.live.outcome";

/** The priority of some words: the words of an error go before routine words, for example a new count. */
export type LivePriority = "routine" | "error";

/** The end of some words in the live region. */
export type LiveOutcome = "said" | "waited" | "replaced" | "dropped";

/** This function makes the counter of the announcements from the global meter provider. */
const announcementCount = (): Counter =>
  metrics.getMeter(RUNTIME_SCOPE).createCounter(LIVE_METRICS.words, { description: "The announcements of the blocks of a page to the live region, by their end", unit: "{announcement}" });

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
   * This function gives words to the region. Within the gap after the last text, the words wait, and newer words of the
   * same priority replace them. The words of an error go first. The default priority is `routine`. Empty words do
   * nothing.
   */
  announce(words: string, priority?: LivePriority): void;
  /** This function stops the timer and removes the element. A later call of `announce` does nothing. */
  remove(): void;
}

/** The rate limit of a live region, with no DOM. */
export interface LiveGate {
  /** This function gives words. The gate writes them at once, or at the end of a gap. */
  say(words: string, priority?: LivePriority): void;
  /** This function stops the timer. The waiting words are not written. */
  stop(): void;
}

/** The lanes of the throttle, the most urgent lane first: the words of an error get written before routine words. */
const PRIORITIES = ["error", "routine"] as const satisfies readonly LivePriority[];

/** The end of an announcement for each end of a value in the throttle. */
const OUTCOMES = { first: "said", waited: "waited", replaced: "replaced", dropped: "dropped" } as const satisfies Record<ThrottleOutcome, LiveOutcome>;

/**
 * This function makes the rate limit of a live region. It starts `write` one time in each gap at most. The words that
 * come within a gap wait. Only the newest words of each priority wait, and the words of an error get written first. The
 * gap, the timer and the waiting words are the work of `throttle` of `@mark1russell7/service`.
 */
export function liveGate(write: (words: string) => void, gapMs: number = LIVE_GAP_MS, clock?: LiveClock): LiveGate {
  const announcements = announcementCount();
  const gate = throttle<string, LivePriority>((words) => write(words), {
    gapMs,
    lanes: PRIORITIES,
    clock,
    onOutcome: (outcome) => announcements.add(1, { [ATTR_LIVE_OUTCOME]: OUTCOMES[outcome] }),
  });
  return {
    say(words, priority = "routine") {
      if (words.trim() !== "") gate.give(words, priority);
    },
    stop: () => gate.stop(),
  };
}

/** The style that hides the region from the eye but keeps it for a screen reader. */
const HIDDEN = "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;";

/**
 * This function adds the polite live region of a page. One page has one region. Make it before the first update. A screen
 * reader says only the changes of a region that it knows already.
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
    announce: (words, priority) => gate.say(words, priority),
    remove() {
      gate.stop();
      element.remove();
    },
  };
}
