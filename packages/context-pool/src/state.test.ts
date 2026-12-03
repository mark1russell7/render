import { describe, expect, it } from "vitest";
import { type ContextAction, actionAt, isGroup, levelCapacity, levelOf, validPath, walkActions } from "./actions.ts";
import { BACK_KEY, CHAIN_KEY, LONG_PRESS_MS, chainItems, isLongPress, levelItems, tubeText } from "./items.ts";
import {
  CHAIN_STEP,
  closePool,
  closedPool,
  isChainPath,
  isDeep,
  openChain,
  openPool,
  poolLevel,
  popLevel,
  popToTop,
  pushGroup,
  retarget,
} from "./state.ts";

const act = (id: string, extra: Partial<ContextAction> = {}): ContextAction => ({ id, label: id, ...extra });
const strategy = (current?: string): ContextAction =>
  act("layout", {
    label: "Layout",
    icon: "dashboard",
    children: [
      ...["packed", "grid"].map((o) => act(`layout/${o}`, { label: o, current: current === o })),
      act("layout/more", { label: "More", children: [act("layout/more/deep")] }),
    ],
  });
const tree: readonly ContextAction[] = [act("undo"), strategy("grid"), act("copy", { disabled: true })];

describe("the action tree", () => {
  it("opens a level by its path, and stops at a step that names no group", () => {
    expect(levelOf(tree, []).actions).toHaveLength(3);
    const level = levelOf(tree, ["layout"]);
    expect(level.groups.map((g) => g.id)).toEqual(["layout"]);
    expect(level.actions.map((a) => a.label)).toEqual(["packed", "grid", "More"]);
    expect(levelOf(tree, ["gone", "layout"]).groups).toEqual([]);
    expect(levelOf(tree, ["layout", "deeper"]).groups).toHaveLength(1);
    expect(levelOf(tree, ["undo"]).groups, "an action is not a group").toEqual([]);
    expect(validPath(tree, ["layout", "layout/more", "x"])).toEqual(["layout", "layout/more"]);
  });

  it("finds an action by its path and its id", () => {
    expect(actionAt(tree, [], "undo")?.id).toBe("undo");
    expect(actionAt(tree, ["layout", "layout/more"], "layout/more/deep")?.id).toBe("layout/more/deep");
    expect(actionAt(tree, ["layout"], "undo")).toBeUndefined();
    expect(actionAt(tree, ["gone"], "undo"), "a bad path finds nothing").toBeUndefined();
  });

  it("walks the tree depth first with the path of each action", () => {
    expect(walkActions(tree).map((p) => [p.action.id, p.path.join("/")])).toEqual([
      ["undo", ""],
      ["layout", ""],
      ["layout/packed", "layout"],
      ["layout/grid", "layout"],
      ["layout/more", "layout"],
      ["layout/more/deep", "layout/layout/more"],
      ["copy", ""],
    ]);
    expect(isGroup(strategy())).toBe(true);
    expect(isGroup(act("x"))).toBe(false);
  });

  it("sizes the face one time for the fullest level", () => {
    expect(levelCapacity([act("a"), strategy()])).toBe(3);
    expect(levelCapacity([strategy()])).toBe(3);
    expect(levelCapacity([strategy()], 0, 1), "a back circle in each nested level").toBe(4);
    expect(levelCapacity([act("a")], 1)).toBe(2);
    expect(levelCapacity([])).toBe(1);
  });
});

describe("the open level as a state machine", () => {
  it("opens on a target at the top level, and keeps the level for the same target", () => {
    const a = {};
    const open = openPool(closedPool, a);
    expect(open).toEqual({ open: true, target: a, path: [] });
    const deep = pushGroup(open, tree, "layout");
    expect(deep.path).toEqual(["layout"]);
    expect(openPool(deep, a), "the same target: the same state").toBe(deep);
    expect(openPool(deep, {}).path, "a new target: the top level").toEqual([]);
  });

  it("resets the path when the target changes, and not for the same target", () => {
    const a = {};
    const deep = pushGroup(openPool(closedPool, a), tree, "layout");
    expect(retarget(deep, a)).toBe(deep);
    expect(retarget(deep, {}).path).toEqual([]);
    expect(retarget(closedPool, a), "a closed pool stays closed").toBe(closedPool);
  });

  it("opens only a group of the current level", () => {
    const open = openPool(closedPool, "n");
    expect(pushGroup(open, tree, "undo"), "an action").toBe(open);
    expect(pushGroup(open, tree, "gone")).toBe(open);
    expect(pushGroup(closedPool, tree, "layout"), "a closed pool").toBe(closedPool);
    const deeper = pushGroup(pushGroup(open, tree, "layout"), tree, "layout/more");
    expect(deeper.path).toEqual(["layout", "layout/more"]);
    expect(poolLevel(tree, deeper).actions.map((a) => a.id)).toEqual(["layout/more/deep"]);
  });

  it("goes back one level, and back to the top", () => {
    const deeper = pushGroup(pushGroup(openPool(closedPool, "n"), tree, "layout"), tree, "layout/more");
    expect(popLevel(deeper).path).toEqual(["layout"]);
    expect(popLevel(popLevel(deeper)).path).toEqual([]);
    const top = popLevel(popLevel(deeper));
    expect(popLevel(top), "the top level stays").toBe(top);
    expect(popToTop(deeper).path).toEqual([]);
    expect(popToTop(top)).toBe(top);
  });

  it("closes to the top level, and a close of a closed pool does nothing", () => {
    const deep = pushGroup(openPool(closedPool, "n"), tree, "layout");
    expect(closePool(deep)).toBe(closedPool);
    expect(closePool(closedPool)).toBe(closedPool);
    expect(openPool(closePool(deep), "n").path, "the next open starts at the top").toEqual([]);
  });

  it("opens the chain level from the top level only", () => {
    const open = openPool(closedPool, "n");
    const chain = openChain(open);
    expect(chain.path).toEqual([CHAIN_STEP]);
    expect(isChainPath(chain.path)).toBe(true);
    expect(isChainPath(["layout"])).toBe(false);
    expect(isChainPath([])).toBe(false);
    expect(openChain(chain)).toBe(chain);
    expect(openChain(closedPool)).toBe(closedPool);
    expect(pushGroup(chain, tree, "layout"), "no group opens in the chain level").toBe(chain);
    expect(poolLevel(tree, chain)).toEqual({ groups: [], actions: [] });
    expect(isDeep(tree, chain)).toBe(true);
    expect(isDeep(tree, open)).toBe(false);
    expect(popLevel(chain).path).toEqual([]);
  });

  it("shows the parent level when an edit removes the open group", () => {
    const deep = pushGroup(openPool(closedPool, "n"), tree, "layout");
    const edited = [act("undo")];
    expect(poolLevel(edited, deep).actions.map((a) => a.id)).toEqual(["undo"]);
    expect(isDeep(edited, deep)).toBe(false);
    const stale = { open: true, target: "n", path: ["gone"] };
    expect(pushGroup(stale, tree, "layout").path, "the bad steps go first").toEqual(["layout"]);
  });
});

describe("the items of a level", () => {
  it("marks the current choice, and puts the back circle first in a nested level", () => {
    const open = openPool(closedPool, "n");
    const top = levelItems(tree, open);
    expect(top.map((i) => i.key)).toEqual(["undo", "layout", "copy"]);
    expect(top.map((i) => i.kind)).toEqual(["action", "group", "action"]);
    expect(top[1]?.icon).toBe("dashboard");
    expect(top[2]?.disabled).toBe(true);
    const inner = levelItems(tree, pushGroup(open, tree, "layout"), { backLabel: "Up" });
    expect(inner.map((i) => i.key)).toEqual([BACK_KEY, "layout/packed", "layout/grid", "layout/more"]);
    expect(inner[0]).toMatchObject({ kind: "back", label: "Up", icon: "←" });
    expect(inner.map((i) => i.current)).toEqual([false, false, true, false]);
  });

  it("adds the chain circle at the top level only", () => {
    const open = openPool(closedPool, "n");
    const top = levelItems(tree, open, { chain: true });
    expect(top.at(-1)).toMatchObject({ key: CHAIN_KEY, kind: "chain", label: "Hierarchy", icon: "⑂" });
    expect(levelItems(tree, open, { chain: true, chainLabel: "Parents", chainIcon: "tree" }).at(-1)).toMatchObject({
      label: "Parents",
      icon: "tree",
    });
    expect(levelItems(tree, pushGroup(open, tree, "layout"), { chain: true }).some((i) => i.kind === "chain")).toBe(false);
    expect(levelItems(tree, openChain(open), { chain: true }).map((i) => i.key)).toEqual([BACK_KEY]);
  });

  it("gives each default icon as a text glyph, never the ligature name of an icon font", () => {
    // The default renderIcon writes the icon as text, so a ligature name such as `account_tree` shows as that text.
    const open = openPool(closedPool, "n");
    const defaults = [
      ...levelItems(tree, open, { chain: true }),
      ...levelItems(tree, pushGroup(open, tree, "layout")),
      ...levelItems(tree, openChain(open), { chain: true }),
    ].filter((i) => i.kind === "back" || i.kind === "chain");
    expect(new Set(defaults.map((i) => i.kind))).toEqual(new Set(["back", "chain"]));
    for (const item of defaults) {
      expect(item.icon, `the ${item.kind} circle`).toBeDefined();
      expect(item.icon, `the ${item.kind} circle`).not.toMatch(/^[a-z][a-z0-9_]{2,}$/u);
    }
  });

  it("shows the hovered name in the tube, else the group name, else the target name", () => {
    expect(tubeText("Undo", levelOf(tree, ["layout"]), "Card")).toBe("Undo");
    expect(tubeText(undefined, levelOf(tree, ["layout"]), "Card")).toBe("Layout");
    expect(tubeText("", levelOf(tree, []), "Card")).toBe("Card");
  });

  it("gives the chain: the root first on the line, the target at the centre of the spiral", () => {
    const chain = chainItems([act("root"), act("doc"), act("obj")], act("pair"));
    expect(chain.map((c) => c.index)).toEqual([0, 1, 2, -1]);
    expect(chain.map((c) => c.slot)).toEqual([0, 1, 2, 3]);
    expect(chain.map((c) => c.order)).toEqual([3, 2, 1, 0]);
    expect(chain.every((c) => c.count === 4)).toBe(true);
    expect(chain.map((c) => c.current)).toEqual([false, false, false, true]);
    expect(chainItems([], act("only"))).toHaveLength(1);
  });

  it("tells a long press from a tap", () => {
    expect(isLongPress(1000, 1000 + LONG_PRESS_MS)).toBe(true);
    expect(isLongPress(1000, 1050)).toBe(false);
    expect(isLongPress(undefined, 5000)).toBe(false);
    expect(isLongPress(0, 100, 50)).toBe(true);
  });
});
