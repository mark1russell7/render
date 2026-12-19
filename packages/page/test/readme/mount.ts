// The typed copy of the example of the README under "The mount". `pnpm typecheck` compiles it, and
// `src/runtime/readme.test.ts` holds the README equal to it. It does not run.

import type { DrawPlan } from "../../src/index.ts";
import type { ModuleLoader, MounterOptions, Theme } from "../../src/runtime/index.ts";

declare const container: HTMLElement;
declare const loader: ModuleLoader;
declare const plan: DrawPlan;
declare const onEvent: MounterOptions["onEvent"];
declare const onProblem: MounterOptions["onProblem"];
declare const table: NonNullable<MounterOptions["table"]>;
declare const nextTheme: Theme;

// readme: start
import { blockMounter, readTheme } from "@mark1russell7/render-page/runtime";

const read = readTheme(document.documentElement); // ok: the theme, err: the tokens that the page does not have
if (read.tag === "err") throw new Error(`the page has no ${read.error.join(", ")}`);
const mounter = blockMounter({ loader, theme: read.value, onEvent, onProblem, table }); // one mounter for one page
const block = mounter.mount(container, plan);
await block.ready; // true when the module drew the block
mounter.setTheme(nextTheme); // one update of each block, with no new mount
block.unmount(); // no node stays
// readme: end
