// The action ring of the nodes of a page, with the action Telemetry. A right-click, a long press or the menu key on a
// block opens the ring. The action Telemetry opens the panel of that block. A host gives more actions as data.

import type { ActionPath, ContextAction } from "@mark1russell7/render-context-pool";
import { bindTrigger, mountContextPool, type ContextPoolHandle, type MountOptions } from "@mark1russell7/render-context-pool/dom";
import type { MountedPage } from "../runtime/page.ts";
import { inspectNode } from "./facts.ts";
import { openPanel } from "./panel.ts";
import type { NodeSignals } from "./signals.ts";
import { countOpen } from "./telemetry.ts";

/** The action that shows the context and the records of a node. A host with a ring of its own puts it in its actions. */
export const TELEMETRY_ACTION: ContextAction = Object.freeze({ id: "page.telemetry", label: "Telemetry" });

/** The options of `nodeRing`. */
export interface NodeRingOptions extends Pick<MountOptions, "settings" | "renderIcon"> {
  /** The mounted page. */
  readonly page: Pick<MountedPage, "layout" | "value" | "plan" | "nodeId">;
  /** The store of the records of the nodes. */
  readonly signals: Pick<NodeSignals, "of">;
  /** This function gives the other actions of a block. The ring shows them before the action Telemetry. */
  readonly actions?: (block: string) => readonly ContextAction[];
  /** This function starts one of the other actions. */
  readonly onRun?: (action: ContextAction, block: string, path: ActionPath) => void;
  /** The element that gets the ring and the panel. The default is the body of the document. */
  readonly parent?: HTMLElement;
  /** The time between two reads of an open panel, in milliseconds. The default is 1000. */
  readonly refreshMs?: number;
}

/** The ring of the nodes of one page. */
export interface NodeRing {
  /** This function opens the panel of a block with no ring, for example from a button. It gives false for a key with no block. */
  inspect(block: string): boolean;
  /** This function closes the ring and the panel, and it removes each listener. Use it before the unmount of the page. */
  stop(): void;
}

/** This function gives the element with the focus, also when it is in a shadow root. */
const focused = (document: Document): Element | null => {
  let element = document.activeElement;
  while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
  return element;
};

/** This function gives the focus to an element that is in the document. */
const giveFocus = (element: Element | null): void => {
  if (element?.isConnected) (element as Partial<HTMLElement>).focus?.();
};

/**
 * This function binds an action ring to each block of a mounted page. The ring has the action Telemetry and the actions
 * of the host. The page has at most one panel, and a new panel closes the one before. After the close, the focus goes
 * back to the element that had it.
 */
export function nodeRing(options: NodeRingOptions): NodeRing {
  const { page, signals, onRun } = options;
  const document = page.layout.element.ownerDocument;
  const parent = options.parent ?? document.body;
  let ring: ContextPoolHandle | undefined;
  let closePanel: (() => void) | undefined;

  const nameOf = (block: string): string => page.value.blocks[block]?.title ?? block;

  const inspect = (block: string, before: Element | null): boolean => {
    if (page.plan(block) === undefined) return false;
    closePanel?.();
    closePanel = openPanel({
      document,
      parent,
      node: page.nodeId(block),
      name: nameOf(block),
      read: () => inspectNode(page, block, signals),
      refreshMs: options.refreshMs ?? 1000,
      onClose: () => {
        closePanel = undefined;
        giveFocus(before);
      },
    });
    countOpen();
    return true;
  };

  const openRing = (block: string, at: MountOptions["at"]): void => {
    ring?.close();
    const before = focused(document);
    let telemetry = false;
    ring = mountContextPool(parent, {
      actions: [...(options.actions?.(block) ?? []), TELEMETRY_ACTION],
      target: page.nodeId(block),
      targetName: nameOf(block),
      at,
      ...(options.settings === undefined ? {} : { settings: options.settings }),
      ...(options.renderIcon === undefined ? {} : { renderIcon: options.renderIcon }),
      onRun(action, path) {
        if (action.id === TELEMETRY_ACTION.id) telemetry = true;
        else onRun?.(action, block, path);
      },
      onClose() {
        ring = undefined;
        // The ring moves the focus when it closes, so the panel opens after that.
        if (telemetry) inspect(block, before);
        else giveFocus(before);
      },
    });
  };

  const unbind = Object.keys(page.value.blocks).flatMap((block) => {
    const slot = page.layout.slot(block);
    return slot === undefined ? [] : [bindTrigger(slot, (at) => openRing(block, at))];
  });

  return {
    inspect: (block) => inspect(block, focused(document)),
    stop() {
      for (const stop of unbind) stop();
      ring?.close();
      closePanel?.();
    },
  };
}
