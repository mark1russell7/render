// This script runs the tests of each package with the JSON reporter, and writes one report for the site.
// The review page reads the report: each defect shows the status of its regression test.
// Without a report, the page shows each defect as "unknown".
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "./is-main.ts";

export interface ReportedTest {
  readonly package: string;
  readonly name: string;
  readonly state: "pass" | "fail" | "skip";
}

interface VitestAssertion {
  readonly status?: string;
  readonly fullName?: string;
  readonly title?: string;
}
export interface VitestJson {
  readonly testResults?: readonly { readonly assertionResults?: readonly VitestAssertion[] }[];
}

/** This function maps the status text of Vitest to the three states of the report. */
export const stateOf = (status: string | undefined): ReportedTest["state"] =>
  status === "passed" ? "pass" : status === "failed" ? "fail" : "skip";

/** This function reads the JSON report of Vitest for one package and returns its tests. */
export function testsOf(pkg: string, json: VitestJson): ReportedTest[] {
  const tests: ReportedTest[] = [];
  for (const file of json.testResults ?? []) {
    for (const t of file.assertionResults ?? []) {
      tests.push({ package: pkg, name: t.fullName ?? t.title ?? "", state: stateOf(t.status) });
    }
  }
  return tests;
}

/** This function makes the text of the report file. */
export const reportText = (tests: readonly ReportedTest[], generatedAt: Date): string =>
  JSON.stringify({ generatedAt: generatedAt.toISOString(), tests }, null, 1);

const PACKAGES = ["optional", "dsl", "node", "biblo", "splay", "seat", "viewer"];

function run(): void {
  const site = join(dirname(fileURLToPath(import.meta.url)), "..");
  const repo = join(site, "..", "..");
  const tmp = join(site, ".report");
  mkdirSync(tmp, { recursive: true });

  const tests: ReportedTest[] = [];
  for (const pkg of PACKAGES) {
    const file = join(tmp, `${pkg}.json`);
    try {
      // One command text with the path in quotes: pnpm needs a shell on Windows (pnpm.cmd), and a path can have a space
      execSync(`pnpm exec vitest run --reporter=json --outputFile="${file}"`, {
        cwd: join(repo, "packages", pkg),
        stdio: "inherit",
      });
    } catch {
      // A failed test still writes the report. The page shows the failure.
    }
    tests.push(...testsOf(pkg, JSON.parse(readFileSync(file, "utf8")) as VitestJson));
  }

  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(join(site, "src", "data"), { recursive: true });
  writeFileSync(join(site, "src", "data", "test-report.json"), reportText(tests, new Date()));
  console.info(`test-report: ${String(tests.length)} tests`);
}

if (isMain(import.meta.url)) run();
