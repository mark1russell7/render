// The two upgrades of a page. A format migration moves a page and its version documents to a newer format: it reads
// only the store key `format`. A shipped upgrade moves a page that a host ships to a newer edition: it is a list of
// typed changes against a base version, and an old base gives a proposal, so no edit of a person is lost.

import { isRecord } from "@mark1russell7/coeval";
import { conflictOf, type VersionConflict } from "@mark1russell7/coeval/versions";
import { err, ok, type Result } from "@mark1russell7/optional";
import { nextStored, type PageChange } from "./changes.ts";
import { formatNumber, readPage, type ReadOptions } from "./check.ts";
import { PAGE_FORMAT, type PageProblem, type StoredPage } from "./format.ts";
import { problem } from "./problem.ts";

/**
 * A migration from one format to the next. `value` changes the value of a page envelope. `change` changes one typed
 * change of a version document to the changes of the next format.
 */
export interface FormatMigration {
  readonly from: string;
  readonly to: string;
  readonly value: (value: unknown) => unknown;
  readonly change: (change: unknown) => readonly unknown[];
}

/**
 * The migrations of this package. page/1 is the first format, so the list is empty. The package that reads page/2
 * adds the migration from page/1.
 */
export const FORMAT_MIGRATIONS: readonly FormatMigration[] = [];

/** This function gives the chain of migrations from a format to the format of this package, or the words of the problem. */
function chainFrom(format: unknown, migrations: readonly FormatMigration[], target: string): Result<FormatMigration[], string> {
  const chain: FormatMigration[] = [];
  let at = format;
  while (at !== target) {
    const number = formatNumber(at);
    const targetNumber = formatNumber(target);
    if (number !== undefined && targetNumber !== undefined && number > targetNumber) return err(`this reader knows ${target}, and the page has the newer format ${String(at)}`);
    const step = migrations.find((m) => m.from === at);
    if (step === undefined || chain.includes(step)) return err(`no migration goes from the format ${String(at)} to ${target}`);
    chain.push(step);
    at = step.to;
  }
  return ok(chain);
}

/**
 * This function moves a stored page to the format of this package. It reads only the store key `format`, and it keeps
 * the other store keys: the content stays the same page, so `version` does not change. The result goes through the
 * check of the page.
 */
export function upgradeFormat(data: unknown, options: ReadOptions & { readonly migrations?: readonly FormatMigration[]; readonly target?: string } = {}): Result<StoredPage, readonly PageProblem[]> {
  if (!isRecord(data)) return err([problem([], "expected a stored page")]);
  const chain = chainFrom(data["format"], options.migrations ?? FORMAT_MIGRATIONS, options.target ?? PAGE_FORMAT);
  if (chain.tag === "err") return err([problem(["format"], chain.error)]);
  let page: Record<string, unknown> = { ...data };
  for (const step of chain.value) page = { ...page, format: step.to, value: step.value(page["value"]) };
  return readPage(page, options);
}

/**
 * This function moves the changes of one version document from its format to the format of this package. A store uses
 * it on each version document of a page in the same batch as `upgradeFormat`. Then a replay uses one change algebra.
 */
export function upgradeChanges(changes: readonly unknown[], format: string, options: { readonly migrations?: readonly FormatMigration[]; readonly target?: string } = {}): Result<readonly unknown[], readonly PageProblem[]> {
  const chain = chainFrom(format, options.migrations ?? FORMAT_MIGRATIONS, options.target ?? PAGE_FORMAT);
  if (chain.tag === "err") return err([problem([], chain.error)]);
  let out: readonly unknown[] = changes;
  for (const step of chain.value) out = out.flatMap((change) => step.change(change));
  return ok(out);
}

/** A new edition of a shipped page: the changes from the base version of the stored copy. */
export interface ShippedUpgrade {
  /** The number of the new edition. */
  readonly edition: number;
  /** The version of the stored page that the changes apply to. */
  readonly base: number;
  /** The typed changes of the new edition. */
  readonly changes: readonly PageChange[];
}

/** The result of a shipped upgrade. */
export type UpgradeResult =
  /** The stored page has this edition or a newer one: nothing changes. */
  | { readonly kind: "current"; readonly page: StoredPage }
  /** The base is the head version: the next version of the page, with the new edition. */
  | { readonly kind: "applied"; readonly page: StoredPage }
  /** A person changed the page after the base: the changes become a proposal, and the owner keeps or drops each one. */
  | { readonly kind: "proposal"; readonly conflict: VersionConflict; readonly edition: number; readonly base: number; readonly changes: readonly PageChange[] };

/**
 * This function applies a new edition of a shipped page. A base that is not the head version gives `CONFLICT`, and the
 * changes become a proposal. A newer edition does not replace the stored copy, so a person loses no edit.
 */
export function upgradeShipped(page: StoredPage, upgrade: ShippedUpgrade, at: string): Result<UpgradeResult, readonly PageProblem[]> {
  if (page.edition === undefined) return err([problem(["edition"], "the page is not a shipped page: it has no edition")]);
  if (!Number.isSafeInteger(upgrade.edition) || upgrade.edition < 1) return err([problem([], "expected the edition of the upgrade: a whole number of 1 or more")]);
  if (page.edition >= upgrade.edition) return ok({ kind: "current", page });
  const conflict = conflictOf(upgrade.base, page.version);
  if (conflict !== undefined) return ok({ kind: "proposal", conflict, edition: upgrade.edition, base: upgrade.base, changes: upgrade.changes });
  const next = nextStored(page, upgrade.changes, at);
  if (next.tag === "err") return next;
  return ok({ kind: "applied", page: { ...next.value, edition: upgrade.edition } });
}

/** This function reads the file of a shipped page: a page of version 1 with an edition. */
export function readShipped(data: unknown, options: ReadOptions = {}): Result<StoredPage, readonly PageProblem[]> {
  const read = readPage(data, options);
  if (read.tag === "err") return read;
  const out: PageProblem[] = [];
  if (read.value.version !== 1) out.push(problem(["version"], "expected the version 1: a host ships a page as a file of version 1"));
  if (read.value.edition === undefined) out.push(problem(["edition"], "expected the edition of the shipped copy"));
  return out.length === 0 ? read : err(out);
}
