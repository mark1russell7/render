// The items of a face: one item for each circle of the current level, and the items of the parent chain.
import type { ActionLevel, ContextAction } from "./actions.ts";
import { type PoolState, isChainPath, poolLevel } from "./state.ts";

/** The key of the back circle. */
export const BACK_KEY = "back";
/** The key of the chain circle: the circle that opens the parent chain. */
export const CHAIN_KEY = "chain";

/** The kind of an item: the back circle, a group, an action or the chain circle. */
export type ItemKind = "back" | "group" | "action" | "chain";

/** One circle of a level. */
export interface PoolItem {
  /** The key of the item: `back`, `chain`, or the id of its action. */
  readonly key: string;
  readonly kind: ItemKind;
  readonly label: string;
  readonly icon?: string;
  /** True for the current choice of the level. */
  readonly current: boolean;
  readonly disabled: boolean;
  /** The action of the item. The back circle and the chain circle have no action. */
  readonly action?: ContextAction;
}

/** The names and the icons of the chain circle and the back circle. `levelItems`, `faceView` and `mountContextPool` take them. */
export interface PoolCircleNames {
  /** The name of the chain circle. The default is `Hierarchy`. */
  readonly chainLabel?: string;
  /** The icon of the chain circle. The default is `⑂`, a text glyph that needs no icon font. */
  readonly chainIcon?: string;
  /** The name of the back circle. The default is `Back`. */
  readonly backLabel?: string;
  /** The icon of the back circle. The default is `←`, a text glyph that needs no icon font. */
  readonly backIcon?: string;
}

/** The options of `levelItems`. */
export interface LevelItemsOptions extends PoolCircleNames {
  /** True to show the chain circle at the top level. The default is false. */
  readonly chain?: boolean;
}

/** This function gives only the names and the icons of the options, so a caller passes them on with no other option. */
export function circleNames(options: PoolCircleNames): PoolCircleNames {
  const { chainLabel, chainIcon, backLabel, backIcon } = options;
  return {
    ...(chainLabel === undefined ? {} : { chainLabel }),
    ...(chainIcon === undefined ? {} : { chainIcon }),
    ...(backLabel === undefined ? {} : { backLabel }),
    ...(backIcon === undefined ? {} : { backIcon }),
  };
}

/**
 * This function gives the items of the current level. A level below the top level starts with the back circle. The
 * top level ends with the chain circle when `options.chain` is true. The chain level has only the back circle.
 */
export function levelItems(
  tree: readonly ContextAction[],
  state: PoolState,
  options: LevelItemsOptions = {},
): PoolItem[] {
  const level = poolLevel(tree, state);
  const chainLevel = isChainPath(state.path);
  const items: PoolItem[] = [];
  if (chainLevel || level.groups.length > 0) {
    items.push({
      key: BACK_KEY,
      kind: "back",
      label: options.backLabel ?? "Back",
      icon: options.backIcon ?? "←",
      current: false,
      disabled: false,
    });
  }
  for (const action of level.actions) {
    items.push({
      key: action.id,
      kind: action.children === undefined ? "action" : "group",
      label: action.label,
      ...(action.icon === undefined ? {} : { icon: action.icon }),
      current: action.current === true,
      disabled: action.disabled === true,
      action,
    });
  }
  if (!chainLevel && level.groups.length === 0 && options.chain === true) {
    items.push({
      key: CHAIN_KEY,
      kind: "chain",
      label: options.chainLabel ?? "Hierarchy",
      icon: options.chainIcon ?? "⑂",
      current: false,
      disabled: false,
    });
  }
  return items;
}

/**
 * This function gives the text of the tube. The tube shows the name of the hovered circle. With no hovered circle, it
 * shows the name of the open group, else the name of the target.
 */
export function tubeText(hoverLabel: string | undefined, level: ActionLevel, targetName: string): string {
  if (hoverLabel !== undefined && hoverLabel !== "") return hoverLabel;
  const group = level.groups.at(-1);
  return group === undefined ? targetName : group.label;
}

/** One node of the parent chain: an ancestor of the target, or the target. */
export interface ChainEntry {
  readonly id: string;
  readonly label: string;
  readonly icon?: string;
}

/** One circle of the parent chain. */
export interface ChainItem {
  readonly entry: ChainEntry;
  /** The index of the ancestor, the root first. The target has the index -1. */
  readonly index: number;
  /** The place on the spiral: 0 is the target at the centre, then its parents outward to the root. */
  readonly order: number;
  /** The place on the line: the root first and the target last. */
  readonly slot: number;
  /** The number of circles of the chain. */
  readonly count: number;
  /** True for the target. */
  readonly current: boolean;
}

/** This function gives the circles of the parent chain. `ancestors` are the ancestors of the target, the root first. */
export function chainItems(ancestors: readonly ChainEntry[], target: ChainEntry): ChainItem[] {
  const count = ancestors.length + 1;
  const item = (entry: ChainEntry, index: number): ChainItem => {
    const slot = index < 0 ? ancestors.length : index;
    return { entry, index, order: ancestors.length - slot, slot, count, current: index < 0 };
  };
  return [...ancestors.map((entry, i) => item(entry, i)), item(target, -1)];
}

/** The time of a long press in milliseconds. A press of this time or longer shows the name and does not start the action. */
export const LONG_PRESS_MS = 650;

/** This function tells if a press is a long press: it started at `pressedAt` and ends at `now`. */
export function isLongPress(pressedAt: number | undefined, now: number, threshold: number = LONG_PRESS_MS): boolean {
  return pressedAt !== undefined && now - pressedAt >= threshold;
}
