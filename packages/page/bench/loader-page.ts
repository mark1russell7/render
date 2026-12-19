// The page of the speed gate of the module loader: 200 blocks over 20 modules, in the false DOM of the unit tests. The
// time goes from the plans to the last call of a mount function. Each import costs a fixed time, as the evaluation of a
// module does in a browser. Thus a loader that imports a module again for each block takes ten times the import time.

import { FakeDocument } from "../test/dom.ts";
import { moduleRef } from "../test/modules.ts";
import { LIGHT } from "../test/themes.ts";
import type { DrawPlan } from "../src/plan.ts";
import type { Mount } from "../src/runtime/contract.ts";
import { moduleLoader, type ModuleLoader } from "../src/runtime/loader.ts";
import { blockMounter } from "../src/runtime/mount.ts";

/** The count of the blocks of the page. */
export const BLOCKS = 200;

/** The count of the modules of the page. Block `i` uses the module `i % MODULES`. */
export const MODULES = 20;

/** The time of one import in milliseconds: the evaluation of a module. */
export const IMPORT_MS = 1;

/** The options of one load of the page. */
export interface PageOptions {
  /**
   * The value `false` gives the fault of the gate: each block gets a new loader, so each block imports its module again.
   * The default is `true`: one loader keeps each import of the page.
   */
  readonly keep?: boolean;
  /** The time of one import in milliseconds. The default is `IMPORT_MS`. */
  readonly importMs?: number;
}

/** The result of one load of the page. */
export interface PageLoad {
  /** The time from the plans to the last call of a mount function, in milliseconds. */
  readonly ms: number;
  /** The count of the imports. */
  readonly imports: number;
  /** The count of the calls of the mount functions. */
  readonly mounts: number;
}

/** This function gives the draw plans of the page, in the order of its blocks. */
export function pagePlans(): DrawPlan[] {
  return Array.from({ length: BLOCKS }, (_, i) => ({
    kind: "draw",
    block: `b${i}`,
    slot: [i],
    view: `view${i % MODULES}`,
    major: 1,
    props: { index: i },
    ...moduleRef(`m${i % MODULES}`, "1.0.0", "mount"),
  }));
}

/** This function holds the thread for a time, as the evaluation of a module does. */
function evaluate(ms: number): void {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // The loop is the cost of the evaluation.
  }
}

/**
 * This function loads the page one time, and it gives the time, the imports and the mounts. It throws when a block does
 * not draw, because a time of a page with a failed block has no meaning.
 */
export async function loadPage(options: PageOptions = {}): Promise<PageLoad> {
  const keep = options.keep ?? true;
  const importMs = options.importMs ?? IMPORT_MS;
  const plans = pagePlans();
  const document = new FakeDocument();
  let imports = 0;
  let mounts = 0;
  let last = 0;
  const problems: string[] = [];
  const mount: Mount = (root) => {
    mounts += 1;
    last = performance.now();
    root.append(document.createElement("p") as unknown as Node);
    return { update: () => undefined, unmount: () => undefined };
  };
  const load = (): Promise<unknown> => {
    imports += 1;
    evaluate(importMs);
    return Promise.resolve({ mount });
  };

  const start = performance.now();
  const loader: ModuleLoader = keep ? moduleLoader({ load }) : { load: (plan) => moduleLoader({ load }).load(plan) };
  const mounter = blockMounter({
    loader,
    theme: LIGHT,
    onEvent: () => undefined,
    onProblem: (problem) => void problems.push(`${problem.block}: ${problem.words}`),
    document: document as unknown as Document,
  });
  const ready = plans.map((plan) => mounter.mount(document.body as unknown as Element, plan).ready);
  const drawn = await Promise.all(ready);
  if (drawn.some((ok) => !ok) || mounts !== BLOCKS) throw new Error(`${mounts} of ${BLOCKS} blocks drew: ${problems.join(", ")}`);
  return { ms: last - start, imports, mounts };
}
