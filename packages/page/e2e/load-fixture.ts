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

/** This function waits for the style sheet of the page, because a module script can start before it loads. */
export async function styled(): Promise<void> {
  if (document.readyState !== "complete") await new Promise((done) => addEventListener("load", done, { once: true }));
}

/** This function reads the rows of a file of the server. */
export async function readRows(name: string, signal?: AbortSignal): Promise<{ readonly id: string; readonly load: number }[]> {
  const answer = await fetch(`/data/${name}.json`, signal === undefined ? {} : { signal });
  return (await answer.json()) as { readonly id: string; readonly load: number }[];
}
