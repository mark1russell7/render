// The typed copy of the example of the README under "Accessibility". `pnpm typecheck` compiles it, and
// `src/runtime/readme.test.ts` holds the README equal to it. It does not run.

import type { DrawPlan, StoredPage } from "../../src/index.ts";
import type { LayoutOptions, ModuleLoader, MounterOptions, Theme } from "../../src/runtime/index.ts";

declare const main: HTMLElement;
declare const page: StoredPage;
declare const plan: DrawPlan;
declare const loader: ModuleLoader;
declare const theme: Theme;
declare const onTab: NonNullable<LayoutOptions["onTab"]>;
declare const onEvent: MounterOptions["onEvent"];
declare const onProblem: MounterOptions["onProblem"];

// readme: start
import { blockMounter, liveRegion, pageLayout, readTheme, REDUCED_MOTION } from "@mark1russell7/render-page/runtime";

const live = liveRegion({ gapMs: 2000 }); // one polite live region for one page
const layout = pageLayout(main, page.value.layout, { onTab, tabListName: () => ({ label: "Views" }) }); // one slot for each block
const mounter = blockMounter({ loader, theme, live, onEvent, onProblem });
const slot = layout.slot("latency"); // undefined for a block that the layout does not have
if (slot !== undefined) mounter.mount(slot, plan);
matchMedia(REDUCED_MOTION).addEventListener("change", () => {
  const read = readTheme(document.documentElement);
  if (read.tag === "ok") mounter.setTheme(read.value);
});
live.announce("The read failed.", "error"); // a routine word does not replace it
// readme: end
