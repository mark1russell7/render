// This script sets the version of each published package, thus the packages keep one version together:
//   pnpm version:set 0.2.0
// With --check, it changes nothing: it fails when a package has another version. The release workflow uses it to
// compare the tag with the packages.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isMain } from "./is-main.ts";
import { PUBLISHED_PACKAGES } from "./packages.ts";

/** This pattern matches a version of Semantic Versioning, with an optional pre-release part. */
export const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/u;

export interface Arguments {
  readonly check: boolean;
  readonly version: string | undefined;
}

/** This function reads the arguments of the command line: the flag `--check` and the version. */
export function parseArguments(args: readonly string[]): Arguments {
  return { check: args.includes("--check"), version: args.find((a) => !a.startsWith("--")) };
}

/** This function tells if a text is a version that the script accepts. */
export const isVersion = (text: string | undefined): text is string => text !== undefined && VERSION_PATTERN.test(text);

/**
 * This function sets the version in the `package.json` of each package. It returns one line for each package.
 * Only the first `"version"` field changes, and the rest of the file stays as it was.
 */
export function setVersions(root: string, version: string, packages: readonly string[] = PUBLISHED_PACKAGES): string[] {
  return packages.map((name) => {
    const file = join(root, "packages", name, "package.json");
    const text = readFileSync(file, "utf8");
    const pkgName = /"name": "([^"]+)"/u.exec(text)?.[1] ?? name;
    writeFileSync(file, text.replace(/"version": "[^"]+"/u, () => `"version": "${version}"`));
    return `${pkgName}: ${version}`;
  });
}

/** This function returns one problem line for each package that has another version than the given one. */
export function checkVersions(root: string, version: string, packages: readonly string[] = PUBLISHED_PACKAGES): string[] {
  const wrong: string[] = [];
  for (const name of packages) {
    const text = readFileSync(join(root, "packages", name, "package.json"), "utf8");
    const pkgName = /"name": "([^"]+)"/u.exec(text)?.[1] ?? name;
    const current = /"version": "([^"]+)"/u.exec(text)?.[1];
    if (current !== version) wrong.push(`${pkgName} has the version ${current ?? "(none)"}, not ${version}`);
  }
  return wrong;
}

/** This function runs the script. It returns the exit code. */
export function main(args: readonly string[], root: string): number {
  const { check, version } = parseArguments(args);
  if (!isVersion(version)) {
    console.error("Give a version, for example: pnpm version:set 0.2.0");
    return 1;
  }
  if (check) {
    const wrong = checkVersions(root, version);
    for (const line of wrong) console.error(line);
    return wrong.length > 0 ? 1 : 0;
  }
  for (const line of setVersions(root, version)) console.info(line);
  return 0;
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2), resolve(import.meta.dirname, ".."));
