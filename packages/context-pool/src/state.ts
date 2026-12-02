// The open level of a context pool as a pure state machine. Each function gives a new state, or the same state object
// when nothing changes. Thus a host writes its store only when the state object changes.
import { type ActionLevel, type ActionPath, type ContextAction, levelOf, validPath } from "./actions.ts";

/**
 * The step of the chain level: the level that shows the parent chain of the target. A group must not use this id.
 */
export const CHAIN_STEP = "@chain";

/** The state of a context pool. `T` is the type of the target: the node that the pool acts on. */
export interface PoolState<T = unknown> {
  /** True when the pool is open. */
  readonly open: boolean;
  /** The target of the pool. A closed pool has no target. */
  readonly target: T | undefined;
  /** The open level path. A closed pool has an empty path. */
  readonly path: ActionPath;
}

/** The closed state: no target and the top level. */
export const closedPool: PoolState<never> = Object.freeze({ open: false, target: undefined, path: Object.freeze([]) });

/**
 * This function opens the pool on a target. A new target starts at the top level. The same target keeps its open
 * level, thus a second open on the same node does not change the level.
 */
export function openPool<T>(state: PoolState<T>, target: T): PoolState<T> {
  if (state.open && state.target === target) return state;
  return { open: true, target, path: [] };
}

/** This function closes the pool. The next open starts at the top level. */
export function closePool<T>(state: PoolState<T>): PoolState<T> {
  return state.open ? closedPool : state;
}

/** This function sets the target of an open pool. A different target resets the path to the top level. */
export function retarget<T>(state: PoolState<T>, target: T): PoolState<T> {
  if (!state.open || state.target === target) return state;
  return { open: true, target, path: [] };
}

/**
 * This function opens a group of the current level. An id that names no group of the current level, and a closed pool,
 * give the same state.
 */
export function pushGroup<T>(state: PoolState<T>, tree: readonly ContextAction[], groupId: string): PoolState<T> {
  if (!state.open || isChainPath(state.path)) return state;
  const path = validPath(tree, state.path);
  const group = levelOf(tree, path).actions.find((a) => a.id === groupId && a.children !== undefined);
  if (group === undefined) return state;
  return { ...state, path: [...path, groupId] };
}

/** This function opens the chain level from the top level. A nested level and a closed pool give the same state. */
export function openChain<T>(state: PoolState<T>): PoolState<T> {
  if (!state.open || state.path.length > 0) return state;
  return { ...state, path: [CHAIN_STEP] };
}

/** This function goes back one level. The top level gives the same state. */
export function popLevel<T>(state: PoolState<T>): PoolState<T> {
  if (state.path.length === 0) return state;
  return { ...state, path: state.path.slice(0, -1) };
}

/** This function goes back to the top level. */
export function popToTop<T>(state: PoolState<T>): PoolState<T> {
  return state.path.length === 0 ? state : { ...state, path: [] };
}

/** This function tells if a path opens the chain level. */
export function isChainPath(path: ActionPath): boolean {
  return path[0] === CHAIN_STEP;
}

/**
 * This function gives the level of a state over a tree. A step that names no group stops the walk. The chain level
 * has no actions.
 */
export function poolLevel(tree: readonly ContextAction[], state: PoolState): ActionLevel {
  if (isChainPath(state.path)) return { groups: [], actions: [] };
  return levelOf(tree, state.path);
}

/** This function tells if the current level is below the top level. Then the face shows a back circle. */
export function isDeep(tree: readonly ContextAction[], state: PoolState): boolean {
  return isChainPath(state.path) || poolLevel(tree, state).groups.length > 0;
}
