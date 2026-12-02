// The actions of a context pool as plain data, and the walk of their tree. The core holds no function: a host maps
// the id of an action to its run.

/** One action of a context pool. An action with `children` is a group: it opens a nested level. */
export interface ContextAction {
  /** The id of the action. The id of a group is a step of a level path. */
  readonly id: string;
  /** The name of the action. The tube shows it, and the button has it as its accessible name. */
  readonly label: string;
  /** The name of the icon. The host draws it. */
  readonly icon?: string;
  /** The actions of the nested level. Their presence makes this action a group. */
  readonly children?: readonly ContextAction[];
  /** True for the current choice of its level. The ring marks it. */
  readonly current?: boolean;
  /** True for an action that the user cannot start at this time. The ring shows it, but a run does nothing. */
  readonly disabled?: boolean;
}

/** A level path: the ids of the open groups, the outermost group first. An empty path is the top level. */
export type ActionPath = readonly string[];

/** One level of the tree. */
export interface ActionLevel {
  /** The open groups, the outermost group first. The top level has no group. */
  readonly groups: readonly ContextAction[];
  /** The actions of the level: the top actions, or the children of the innermost group. */
  readonly actions: readonly ContextAction[];
}

/** An action and its path: the ids of the groups above it. */
export interface PlacedAction {
  readonly action: ContextAction;
  readonly path: ActionPath;
}

/** This function tells if an action is a group. */
export function isGroup(action: ContextAction): boolean {
  return action.children !== undefined;
}

/**
 * This function gives the level that a path opens. A step that names no group of its level stops the walk. Thus a
 * group that an edit removed shows its parent level, not an empty level.
 */
export function levelOf(tree: readonly ContextAction[], path: ActionPath): ActionLevel {
  const groups: ContextAction[] = [];
  let actions: readonly ContextAction[] = tree;
  for (const id of path) {
    const group = actions.find((a) => a.id === id && a.children !== undefined);
    if (group?.children === undefined) break;
    groups.push(group);
    actions = group.children;
  }
  return { groups, actions };
}

/** This function gives the part of a path that names groups of the tree. The walk stops at the first bad step. */
export function validPath(tree: readonly ContextAction[], path: ActionPath): ActionPath {
  return levelOf(tree, path).groups.map((g) => g.id);
}

/**
 * This function finds an action by its path and its id. The path names the groups above the action. A path that does
 * not name groups of the tree gives `undefined`.
 */
export function actionAt(tree: readonly ContextAction[], path: ActionPath, id: string): ContextAction | undefined {
  const level = levelOf(tree, path);
  if (level.groups.length !== path.length) return undefined;
  return level.actions.find((a) => a.id === id);
}

/** This function gives each action of the tree with its path, depth first, in the order of the tree. */
export function walkActions(tree: readonly ContextAction[]): PlacedAction[] {
  const out: PlacedAction[] = [];
  const visit = (actions: readonly ContextAction[], path: ActionPath): void => {
    for (const action of actions) {
      out.push({ action, path });
      if (action.children !== undefined) visit(action.children, [...path, action.id]);
    }
  };
  visit(tree, []);
  return out;
}

/**
 * This function gives the largest number of circles of a level of the tree. The host sizes the face one time for it,
 * thus the face does not change size between the levels. `extraTop` adds circles to the top level, and `extraNested`
 * adds circles to each nested level (for example a back circle). The result is 1 or more.
 */
export function levelCapacity(tree: readonly ContextAction[], extraTop = 0, extraNested = 0): number {
  let most = tree.length + extraTop;
  const visit = (actions: readonly ContextAction[]): void => {
    for (const action of actions) {
      if (action.children === undefined) continue;
      most = Math.max(most, action.children.length + extraNested);
      visit(action.children);
    }
  };
  visit(tree);
  return Math.max(1, most);
}
