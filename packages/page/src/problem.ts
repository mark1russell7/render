// The problems of a page: a JSON Pointer and words, the same form as the problems of the catalog of components.

import type { Path } from "@mark1russell7/optional/read";
import { pointerText } from "@mark1russell7/optional/schema";
import type { PageProblem } from "./format.ts";

export type { Path } from "@mark1russell7/optional/read";

/** This function makes a problem at a path. */
export function problem(path: Path, words: string): PageProblem {
  return { pointer: pointerText(path), words };
}

/** This function gives the text of a found value for the words of a problem: a text stays, and other values are JSON. */
export function foundText(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value) ?? typeof value;
}

/** This function gives the words of a problem for a person: the pointer and the words. */
export function problemText(p: PageProblem): string {
  return p.pointer === "" ? p.words : `${p.pointer}: ${p.words}`;
}

/** This function puts a path before the pointer of each problem. */
export function under(path: Path, problems: readonly PageProblem[]): PageProblem[] {
  const prefix = pointerText(path);
  return problems.map((p) => ({ pointer: prefix + p.pointer, words: p.words }));
}
