// The typed copy of the example of the README under "The fast start". `pnpm typecheck` compiles it, and
// `src/runtime/readme.test.ts` holds the README equal to it. It does not run.

import type { StoredPage } from "../../src/index.ts";
import type { StartPageOptions } from "../../src/start/index.ts";

declare const main: HTMLElement;
declare const page: StoredPage;
declare const catalog: StartPageOptions["catalog"];
declare const procedures: StartPageOptions["procedures"];
declare const call: StartPageOptions["call"];

// readme: start
import { startPage } from "@mark1russell7/render-page/start";

const made = await startPage(main, page.value, { catalog, procedures, call, table: "table.rows" });
if (made.tag === "ok") await made.value.ready; // the same result as mountPage
// readme: end
