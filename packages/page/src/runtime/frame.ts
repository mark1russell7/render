// The frame of a block in its slot: the title, the note and the marks of its draw plan around the component. A frame
// draws each kind of plan: a component, the table view of a block whose view is missing, and a hidden block. The
// component stays in the page when the words around it change, so it keeps its state and its focus.

import type { Block } from "../format.ts";
import type { BlockPlan, DrawPlan } from "../plan.ts";
import type { LivePriority } from "./live.ts";
import type { BlockHandle, BlockMounter } from "./mount.ts";

/** The attribute of the title of a block. */
export const TITLE_ATTRIBUTE = "data-page-title";

/** The attribute of the note of a block. */
export const NOTE_ATTRIBUTE = "data-page-note";

/** The attribute of the words of a missing part. */
export const MISSING_ATTRIBUTE = "data-page-missing";

/** The attribute of one mark of a block. Its value is the kind of the mark. */
export const MARK_ATTRIBUTE = "data-page-mark";

/** The kind of a mark: the data has no result yet, the rows are cut, or the call of the block runs or failed. */
export type MarkKind = "reading" | "cut" | "busy" | "failed";

/** One mark of a block, in words. A mark is text, so it does not depend on a color. */
export interface PlanMark {
  readonly kind: MarkKind;
  readonly words: string;
}

/** This function gives the marks of a plan, in the order of the page. */
export function planMarks(plan: BlockPlan): PlanMark[] {
  if (plan.kind === "hidden") return [];
  const out: PlanMark[] = [];
  if (plan.kind === "draw" && plan.reading === true) out.push({ kind: "reading", words: "The page reads the data." });
  if (plan.kind === "draw" && plan.cut !== undefined) {
    const { shown, total } = plan.cut;
    out.push({ kind: "cut", words: total === undefined ? `The block shows the first ${shown} rows.` : `The block shows ${shown} of ${total} rows.` });
  }
  if (plan.call !== undefined) out.push("busy" in plan.call ? { kind: "busy", words: "The action runs." } : { kind: "failed", words: `The action failed: ${plan.call.failed}` });
  return out;
}

/** The parts of the page that a frame uses. */
export interface FrameOptions {
  readonly document: Document;
  /** The slot of the block in the layout. */
  readonly slot: HTMLElement;
  /** The key of the block. */
  readonly key: string;
  /** The title and the note of the block. */
  readonly block: Pick<Block, "title" | "note">;
  /** The level of the heading of a title. */
  readonly headingLevel: number;
  /** The prefix of the ids of the page. */
  readonly id: string;
  readonly mounter: BlockMounter;
  /** This function gives the plan of the table view for a missing view. A page with no table view has no such function. */
  readonly tablePlan?: (plan: Extract<BlockPlan, { kind: "missing" }>) => DrawPlan;
  /** This function gives words to the live region of the page. */
  readonly announce: (words: string, priority: LivePriority) => void;
}

/** The frame of one block. */
export interface BlockFrame {
  /**
   * This function draws a plan. `newData` tells that the data of the block can have changed. Without it, a component that
   * is in the page gets no update.
   */
  draw(plan: BlockPlan, newData: boolean): void;
  /** The end of the last mount: true when the component of the block drew, or when the block is hidden. */
  readonly ready: Promise<boolean>;
  /** This function stops the component of the block. */
  unmount(): void;
}

/** This function makes the frame of a block in its slot. The first plan mounts the component. */
export function blockFrame(options: FrameOptions): BlockFrame {
  const { document, slot, key, block, mounter, tablePlan, announce } = options;

  const part = (tag: string, attribute: string, words?: string): HTMLElement => {
    const element = document.createElement(tag);
    element.setAttribute(attribute, "");
    if (words === undefined) element.hidden = true;
    else element.textContent = words;
    return element;
  };

  const missing = part("p", MISSING_ATTRIBUTE);
  const body = document.createElement("div");
  const marks = document.createElement("div");
  if (block.title !== undefined) {
    const title = part(`h${options.headingLevel}`, TITLE_ATTRIBUTE, block.title);
    title.id = `${options.id}-block-${key}-title`;
    slot.setAttribute("role", "group");
    slot.setAttribute("aria-labelledby", title.id);
    slot.append(title);
  }
  slot.append(missing, body);
  if (block.note !== undefined) slot.append(part("p", NOTE_ATTRIBUTE, block.note));
  slot.append(marks);

  let mounted: { readonly handle: BlockHandle; readonly kind: BlockPlan["kind"] } | undefined;
  let ready: Promise<boolean> = Promise.resolve(true);
  let said = "";
  let marked = "[]";
  let drawn = false;

  const unmount = (): void => {
    mounted?.handle.unmount();
    mounted = undefined;
  };

  /** This function mounts the component of a plan, or it gives the plan to the component that is in the page. */
  const show = (kind: BlockPlan["kind"], plan: DrawPlan, newData: boolean): void => {
    if (mounted?.kind === kind) {
      if (newData) mounted.handle.update(plan);
      return;
    }
    unmount();
    const handle = mounter.mount(body, plan);
    mounted = { handle, kind };
    ready = kind === "draw" ? handle.ready : handle.ready.then(() => false);
  };

  /** This function shows words that tell a failure. The live region says them, but not for the first draw of the page. */
  const tell = (words: string): void => {
    if (drawn) announce(block.title === undefined ? words : `${block.title}: ${words}`, "error");
  };

  return {
    get ready() {
      return ready;
    },
    unmount,
    draw(plan, newData) {
      slot.hidden = plan.kind === "hidden";
      slot.setAttribute("aria-busy", String(plan.kind === "draw" && (plan.reading === true || (plan.call !== undefined && "busy" in plan.call))));

      const reason = plan.kind === "missing" ? `This part is missing: ${plan.missing}` : "";
      if (reason !== said) {
        said = reason;
        missing.textContent = reason;
        missing.hidden = reason === "";
        if (reason !== "") tell(reason);
      }

      const next = planMarks(plan);
      const text = JSON.stringify(next);
      if (text !== marked) {
        marked = text;
        marks.replaceChildren(
          ...next.map(({ kind, words }) => {
            const mark = part("p", MARK_ATTRIBUTE, words);
            mark.setAttribute(MARK_ATTRIBUTE, kind);
            return mark;
          }),
        );
        for (const { kind, words } of next) if (kind === "failed") tell(words);
      }
      drawn = true;

      if (plan.kind === "draw") show("draw", plan, newData);
      else if (plan.kind === "missing" && plan.fallback === "table" && tablePlan !== undefined) show("missing", tablePlan(plan), newData);
      else {
        unmount();
        ready = Promise.resolve(plan.kind === "hidden");
      }
    },
  };
}
