// The host of a page document: one call of `startPage`. The query `page=faults` gives the page with the blocks that fail.

import { startPage, type MountedPage, type RuntimeProblem } from "../src/start/index.ts";
import { readRows, startLoad, styled } from "./load-fixture.ts";
import { FAULT_PAGE, SERVICE_CATALOG, SERVICE_PAGE, SERVICE_PROCEDURES } from "./service-page.ts";

/** The parts of the page that a test uses. */
export interface DocumentFixture {
  readonly page: MountedPage;
  readonly problems: RuntimeProblem[];
  /** The link state after each change of it. */
  readonly links: unknown[];
}

declare global {
  interface Window {
    documentFixture: DocumentFixture;
  }
}

const fixture = startLoad();
await styled();

const problems: RuntimeProblem[] = [];
const links: unknown[] = [];
const made = await startPage(document.querySelector("main") as HTMLElement, location.search === "?page=faults" ? FAULT_PAGE : SERVICE_PAGE, {
  catalog: SERVICE_CATALOG,
  procedures: SERVICE_PROCEDURES,
  async call({ procedure, input, signal }) {
    if (procedure === "hosts.list") return readRows("hosts", signal);
    const { least } = input as { readonly least: number };
    return (await readRows("services", signal)).filter((row) => row.load >= least);
  },
  table: "fixture.table",
  layout: { tabListName: () => ({ label: "Service views" }) },
  onLink: (link) => void links.push(link),
  onProblem: (problem) => void problems.push(problem),
});
if (made.tag === "err") throw new Error(made.error.words);
window.documentFixture = { page: made.value, problems, links };
await Promise.all([made.value.ready, made.value.state.settled()]);
fixture.readyMs = performance.now();
