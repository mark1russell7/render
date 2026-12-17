// The counts that the fixture modules and the test share. A module of a page is a separate file, so the counts are on
// the window.

/** The calls of the fixture component, and the count of its components that did not stop. */
export interface Counts {
  mounts: number;
  updates: string[];
  unmounts: number;
}

declare global {
  interface Window {
    counts?: Counts;
  }
}

/** This function gives the counts of the page. */
export const counts = (): Counts => (window.counts ??= { mounts: 0, updates: [], unmounts: 0 });
