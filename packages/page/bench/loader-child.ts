// One child of the speed gate of the module loader: `node bench/loader-child.ts [--keep false] --case page`. It loads
// the page one time and writes the child line of `@mark1russell7/rigor-bench`: the time, the count of imports and a hash.

import { parseArgs } from "node:util";
import { loadPage } from "./loader-page.ts";

const { values } = parseArgs({ options: { keep: { type: "string", default: "true" }, case: { type: "string" } } });
const load = await loadPage({ keep: values.keep !== "false" });
// The hash is the same for each load of one build, so a load that draws another page fails the run.
const hash = `imports=${load.imports} mounts=${load.mounts}`;
process.stdout.write(`${JSON.stringify({ ms: load.ms, hash, imports: load.imports })}\n`);
