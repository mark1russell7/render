// The typed copy of the example of the README under "The page". `pnpm typecheck` compiles it, and
// `src/runtime/readme.test.ts` holds the README equal to it. It does not run.

import type { StoredPage } from "../../src/index.ts";
import type { MountPageOptions } from "../../src/runtime/index.ts";

declare const main: HTMLElement;
declare const page: StoredPage;
declare const catalog: MountPageOptions["catalog"];
declare const procedures: MountPageOptions["procedures"];
declare const call: MountPageOptions["call"];
declare const problems: HTMLElement;

// readme: start
import { errorView } from "@mark1russell7/otel-ts/error-view";
import { mountPage } from "@mark1russell7/render-page/runtime";

const made = mountPage(main, page.value, {
  catalog, // the catalog of components of the host
  procedures, // the facts of each procedure: its effect and the flag for page actions
  call, // the caller of the host: ({ procedure, input, signal }) => output
  table: "table.rows", // the component that shows the data of a block that fails
  onProblem: (problem) => problems.append(errorView(problem.record)),
});
if (made.tag === "err") problems.append(errorView(made.error.record));
else await made.value.ready; // true when each block shows its component
// readme: end
