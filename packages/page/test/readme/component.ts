// The typed copy of the example of the README under "The components of a catalog". `pnpm typecheck` compiles it, and
// `src/runtime/readme.test.ts` holds the README equal to it. It does not run.

import type { ComponentLogger, MountPageOptions } from "../../src/runtime/index.ts";

declare const container: HTMLElement;
declare const page: unknown;
declare const options: Omit<MountPageOptions, "adapt">;
declare const css: string;
declare const logger: ComponentLogger;

// readme: start
import { mountPage, mountPlan } from "@mark1russell7/render-page/runtime";

const mounted = mountPage(container, page, {
  ...options,
  // A chart has the contract of the catalog, and each other module has the type Mount
  adapt: (mount, { view }) => (view.startsWith("chart.") ? mountPlan(mount, { css, logger }) : mount),
});
// readme: end
export { mounted };
