// The speed gate of the module loader: `node bench/loader-gate.ts [--keep false] [--out <file>]`. It starts one fresh
// process for each load of the page of 200 blocks over 20 modules, and it gives the verdict of the rung. The gate fails
// when the rung is not `within`. `--keep false` gives the fault of the gate: each block imports its module again.
// The times are reliable only on a runner with no other load, so CI starts the gate, not a shared computer.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { benchEnv, freshArms } from "@mark1russell7/rigor-bench/fresh";
import { loaderVerdict, RUNS } from "./loader-verdict.ts";

const { values } = parseArgs({ options: { keep: { type: "string", default: "true" }, out: { type: "string" } } });
const child = join(import.meta.dirname, "loader-child.ts");

const run = await freshArms({
  arms: [{ id: "page", case: "page" }],
  command: [process.execPath, child, "--keep", values.keep],
  rounds: RUNS,
  warmUp: 2,
  timeoutMs: 60_000,
});

const imports = run.processes.map((p) => {
  const count = p.fields?.extra?.["imports"];
  if (typeof count !== "number") throw new TypeError(`the child of round ${p.round} gave no count of imports`);
  return count;
});
const at = new Date().toISOString();
const verdict = loaderVerdict({ times: run.processes.map((p) => p.ms), imports, commit: process.env["GITHUB_SHA"] ?? "local", at });

const lines = [`${verdict.rung}: ${verdict.outcome}. ${verdict.reason}`, ...verdict.budgets.map((b) => `- ${b.measure}: ${b.outcome}. ${b.reason}`), ...run.warnings.map((w) => `warning: ${w}`)];
process.stdout.write(`${lines.join("\n")}\n`);
if (values.out !== undefined) {
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, `${JSON.stringify({ env: benchEnv(), keep: values.keep, verdict, processes: run.processes }, null, 2)}\n`);
}
process.exitCode = verdict.outcome === "within" ? 0 : 1;
