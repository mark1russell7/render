// The fallback of a block that fails: words that name the missing part with the reason, and the table view of the data.
// The table view is a component of the catalog. It mounts by the same contract in a root of its own.

import type { ErrorRecord } from "@mark1russell7/otel-ts/error";
import type { ModuleRef } from "./address.ts";

/** The name of the part with the words of a fallback. The style of a page reaches it with `::part(missing)`. */
export const MISSING_PART = "missing";

/** The attribute of the host element of the table view in a block that failed. Its value is the key of the block. */
export const FALLBACK_ATTRIBUTE = "data-page-fallback";

/** The component of the catalog that shows the data of a block that failed. It must take the data of each shape. */
export interface TableView extends ModuleRef {
  /** The id of the component record. */
  readonly view: string;
  /** The props of the component. The default is an empty object. */
  readonly props?: unknown;
}

/** The table view in a block: the part of a block handle that the fallback uses. */
export interface TableHandle {
  readonly element: HTMLElement;
  readonly ready: Promise<boolean>;
  update(data: unknown): void;
  unmount(): void;
}

/** The parts of the runtime that a fallback uses. */
export interface FallbackOptions {
  readonly document: Document;
  /** The root of the block. */
  readonly root: ShadowRoot;
  /** This function adds a style to the root. */
  readonly addStyle: (css: string) => void;
  /** This function mounts the table view at the end of the root. A host with no table view has no such function. */
  readonly mountTable?: (data: unknown) => TableHandle;
}

/** The fallback of one block. */
export interface Fallback {
  /** This function shows the words and the data in the empty root of the block. */
  show(words: string, data: unknown): void;
  /** This function shows new data. With no data, the fallback has only its words. */
  update(data: unknown): void;
  /** This function takes the fallback out of the root for one try of the component. The table view keeps its state. */
  hide(): void;
  /** This function removes the fallback and stops the table view. */
  remove(): void;
  /** The end of the mount of the table view, or undefined when the fallback has only its words. */
  readonly ready: Promise<boolean> | undefined;
}

const STYLE = `
[part="${MISSING_PART}"] { margin: 0 0 0.5em; padding: 0.5em 0.75em; border: 1px solid var(--line); background: var(--soft); color: var(--ink); font-family: var(--font-body); overflow-wrap: anywhere; }
`;

/**
 * This function gives the words of a fallback: the name of the missing part, and the reason with its cause. The cause
 * comes from the error record, so it passed the redaction of secrets.
 */
export function missingWords(view: string, words: string, record: ErrorRecord): string {
  const cause = record.causes[1]?.message ?? "";
  return `The part ${view} is missing: ${words}${cause === "" ? "" : ` (${cause})`}.`;
}

/** This function makes the fallback of one block. It draws nothing before `show`. */
export function blockFallback(options: FallbackOptions): Fallback {
  const { document, root, addStyle, mountTable } = options;
  const note = document.createElement("p");
  note.setAttribute("part", MISSING_PART);
  let table: TableHandle | undefined;

  const update = (data: unknown): void => {
    if (data !== undefined && table !== undefined) table.update(data);
    else if (data !== undefined) table = mountTable?.(data);
    else {
      table?.unmount();
      table = undefined;
    }
  };

  return {
    show(words, data) {
      addStyle(STYLE);
      note.textContent = words;
      root.append(note);
      if (table !== undefined) root.append(table.element);
      update(data);
    },
    update,
    hide() {
      note.remove();
      table?.element.remove();
    },
    remove() {
      note.remove();
      update(undefined);
    },
    get ready() {
      return table?.ready;
    },
  };
}
