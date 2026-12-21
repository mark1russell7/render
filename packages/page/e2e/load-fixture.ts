// The parts that the page of a document and the page of code share: the read of the rows, the wait for the style sheet,
// and the capture of the uncaught errors. Thus a load that is fast because it failed does not count.

import { capturePageErrors, type PageHealthRecord } from "@mark1russell7/otel-ts/page-health";

/** The facts of a load that the load test reads. */
export interface LoadFixture {
  /** The time from the start of the navigation to the end of the draw of each block with its data, in milliseconds. */
  readyMs?: number;
  /** The records of the uncaught errors and the rejections of the page. */
  readonly errors: PageHealthRecord[];
}

declare global {
  interface Window {
    loadFixture: LoadFixture;
  }
}

/** This function starts the capture of the errors of the page. */
export function startLoad(): LoadFixture {
  const fixture: LoadFixture = { errors: [] };
  window.loadFixture = fixture;
  capturePageErrors({ onRecord: (record) => void fixture.errors.push(record) });
  return fixture;
}

/**
 * This function waits for the style sheets of the page, because a module script can start before they load. It does not
 * wait for the `load` event of the window, because that event also waits for each preload link of a module.
 */
export async function styled(): Promise<void> {
  const waiting = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).filter((link) => link.sheet === null);
  await Promise.all(
    waiting.map(
      (link) =>
        new Promise((done) => {
          link.addEventListener("load", done, { once: true });
          link.addEventListener("error", done, { once: true });
        }),
    ),
  );
}

/** This function reads the rows of a file of the server. */
export async function readRows(name: string, signal?: AbortSignal): Promise<{ readonly id: string; readonly load: number }[]> {
  const answer = await fetch(`/data/${name}.json`, signal === undefined ? {} : { signal });
  return (await answer.json()) as { readonly id: string; readonly load: number }[];
}
