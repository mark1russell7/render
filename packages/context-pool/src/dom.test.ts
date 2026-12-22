import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContextAction } from "./actions.ts";
import {
  RING_CONTROLS,
  SWELL_ATTRIBUTE,
  bindTrigger,
  focusAfter,
  mountContextPool,
  touchOpensRing,
  type MountOptions,
  type TouchPress,
} from "./dom.ts";

// A small fake DOM: the shell uses only these parts of the DOM, thus the test needs no browser.
type Listener = (event: FakeEvent) => void;

class FakeEvent {
  defaultPrevented = false;
  readonly type: string;
  readonly init: Record<string, unknown>;
  target: FakeElement | null;
  constructor(type: string, init: Record<string, unknown> = {}, target: FakeElement | null = null) {
    this.type = type;
    this.init = init;
    this.target = target;
  }
  get key(): unknown {
    return this.init["key"];
  }
  get clientX(): unknown {
    return this.init["clientX"];
  }
  get clientY(): unknown {
    return this.init["clientY"];
  }
  get pointerType(): unknown {
    return this.init["pointerType"];
  }
  preventDefault(): void {
    this.defaultPrevented = true;
  }
}

class FakeTarget {
  private readonly listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, fn: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(fn);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn);
  }
  dispatch(event: FakeEvent): FakeEvent {
    // A copy, because a listener can remove itself during the loop.
    for (const fn of Array.from(this.listeners.get(event.type) ?? [])) fn(event);
    return event;
  }
  count(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

class FakeElement extends FakeTarget {
  className = "";
  type = "";
  ownText = "";
  readonly style: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  readonly tagName: string;
  readonly ownerDocument: FakeDocument;
  constructor(tagName: string, ownerDocument: FakeDocument) {
    super();
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
  }
  get textContent(): string {
    return this.ownText + this.children.map((c) => c.textContent).join("");
  }
  set textContent(text: string) {
    this.ownText = text;
    this.children = [];
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  append(...nodes: FakeElement[]): void {
    for (const n of nodes) {
      n.remove();
      n.parent = this;
      this.children.push(n);
    }
  }
  replaceChildren(...nodes: FakeElement[]): void {
    for (const c of this.children) c.parent = null;
    this.children = [];
    this.append(...nodes);
  }
  remove(): void {
    if (this.parent === null) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  contains(node: FakeElement): boolean {
    for (let n: FakeElement | null = node; n !== null; n = n.parent) if (n === this) return true;
    return false;
  }
  get isConnected(): boolean {
    return this.ownerDocument.body.contains(this);
  }
  focus(): void {
    const before = this.ownerDocument.activeElement;
    if (before === this) return;
    this.ownerDocument.activeElement = this;
    before?.dispatch(new FakeEvent("blur", {}, before));
    this.dispatch(new FakeEvent("focus", {}, this));
  }
  click(): void {
    this.dispatch(new FakeEvent("click", {}, this));
  }
  /** This function sends a key to the element, and the event bubbles to its parents, as in a browser. */
  key(key: string): FakeEvent {
    const event = new FakeEvent("keydown", { key }, this);
    this.dispatch(event);
    for (let n = this.parent; n !== null; n = n.parent) n.dispatch(event);
    return event;
  }
  /** This function sends a pointer event to the element and then to the document, as a capture listener sees it. */
  pointer(type: string, init: Record<string, unknown> = {}): FakeEvent {
    const event = new FakeEvent(type, init, this);
    this.ownerDocument.dispatch(event);
    this.dispatch(event);
    return event;
  }
}

class FakeDocument extends FakeTarget {
  activeElement: FakeElement | null = null;
  readonly body = new FakeElement("body", this);
  readonly defaultView = { innerWidth: 1000, innerHeight: 800 };
  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
}

const act = (id: string, extra: Partial<ContextAction> = {}): ContextAction => ({ id, label: id, ...extra });
const tree: readonly ContextAction[] = [
  act("undo", { label: "Undo", icon: "undo" }),
  act("layout", { label: "Layout", children: [act("grid", { label: "Grid" }), act("packed", { label: "Packed", current: true })] }),
  act("copy", { label: "Copy", disabled: true }),
];

function setup(extra: Partial<MountOptions> = {}) {
  const doc = new FakeDocument();
  const opener = doc.createElement("button");
  const host = doc.createElement("div");
  doc.body.append(opener, host);
  opener.focus();
  const onRun = vi.fn<MountOptions["onRun"]>();
  const onClose = vi.fn<() => void>();
  const handle = mountContextPool(host as unknown as HTMLElement, {
    actions: tree,
    target: "node-1",
    targetName: "Card",
    at: { x: 500, y: 400 },
    onRun,
    onClose,
    ...extra,
  });
  const root = handle.element as unknown as FakeElement;
  const buttons = (): FakeElement[] => root.children.filter((c) => c.tagName === "button");
  const labels = (): (string | null)[] => buttons().map((b) => b.getAttribute("aria-label"));
  const tube = (): FakeElement | undefined => root.children.find((c) => c.className === "context-pool__tube");
  const active = (): string | null | undefined => doc.activeElement?.getAttribute("aria-label");
  return { doc, opener, host, handle, root, buttons, labels, tube, active, onRun, onClose };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the focus after a key", () => {
  it("moves round the ring and wraps, and goes to the first and the last circle", () => {
    expect(focusAfter(0, 3, "ArrowRight")).toBe(1);
    expect(focusAfter(2, 3, "ArrowDown")).toBe(0);
    expect(focusAfter(0, 3, "ArrowLeft")).toBe(2);
    expect(focusAfter(1, 3, "ArrowUp")).toBe(0);
    expect(focusAfter(1, 3, "Home")).toBe(0);
    expect(focusAfter(0, 3, "End")).toBe(2);
    expect(focusAfter(-1, 3, "ArrowRight"), "no focus: the first circle").toBe(0);
    expect(focusAfter(-1, 3, "ArrowLeft"), "no focus: the last circle").toBe(2);
    expect(focusAfter(0, 3, "a")).toBeUndefined();
    expect(focusAfter(0, 0, "ArrowRight")).toBeUndefined();
  });
});

describe("the shell of the DOM", () => {
  it("draws a menu of buttons with accessible names, and gives the focus to the first circle", () => {
    const { root, labels, active, tube, host, buttons } = setup();
    expect(root.getAttribute("role")).toBe("menu");
    expect(root.getAttribute("aria-label")).toBe("Actions of Card");
    expect(root.className).toBe("context-pool context-pool--watch");
    expect(host.children).toContain(root);
    expect(labels()).toEqual(["Undo", "Layout", "Copy"]);
    expect(buttons().map((b) => b.getAttribute("role"))).toEqual(["menuitem", "menuitem", "menuitem"]);
    expect(buttons()[1]?.getAttribute("aria-haspopup")).toBe("menu");
    expect(buttons()[2]?.getAttribute("aria-disabled")).toBe("true");
    expect(buttons()[0]?.textContent, "the default icon is the icon name").toBe("undo");
    expect(buttons()[1]?.textContent, "no icon: the first letter").toBe("L");
    expect(active()).toBe("Undo");
    expect(tube()?.textContent).toBe("Undo");
    expect(root.style["position"]).toBe("fixed");
  });

  it("keeps the face inside the viewport", () => {
    const { root } = setup({ at: { x: 0, y: 0 } });
    expect(root.style["left"]).toBe("8px");
    expect(root.style["top"]).toBe("8px");
  });

  it("moves the focus with the arrows", () => {
    const { root, active } = setup();
    root.key("ArrowRight");
    expect(active()).toBe("Layout");
    root.key("ArrowLeft");
    root.key("ArrowLeft");
    expect(active()).toBe("Copy");
    root.key("Home");
    expect(active()).toBe("Undo");
    expect(root.key("x").defaultPrevented).toBe(false);
  });

  it("opens a group on Enter, with the back circle first and the focus on the current choice", () => {
    const { root, labels, active, tube, buttons, handle } = setup();
    root.key("ArrowRight");
    expect(root.key("Enter").defaultPrevented).toBe(true);
    expect(handle.state().path).toEqual(["layout"]);
    expect(labels()).toEqual(["Back", "Grid", "Packed"]);
    expect(buttons()[2]?.getAttribute("aria-current")).toBe("true");
    expect(buttons()[2]?.className).toContain("is-current");
    expect(active()).toBe("Packed");
    expect(tube()?.textContent).toBe("Packed");
    root.key("Backspace");
    expect(labels()).toEqual(["Undo", "Layout", "Copy"]);
    root.key("ArrowRight");
    root.key("Enter");
    root.key("Home");
    root.key("Enter");
    expect(handle.state().path, "Enter on the back circle").toEqual([]);
    expect(root.key("Backspace").defaultPrevented, "the top level has no back").toBe(false);
  });

  it("runs an action with its path, closes and returns the focus", () => {
    const { root, onRun, onClose, doc, opener, host, handle } = setup();
    root.key("ArrowRight");
    root.key("Enter");
    root.key("ArrowLeft");
    root.key("Enter");
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onRun.mock.calls[0]?.[0]?.id).toBe("grid");
    expect(onRun.mock.calls[0]?.[1]).toEqual(["layout"]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(host.children).not.toContain(root);
    expect(doc.activeElement).toBe(opener);
    expect(handle.state().open).toBe(false);
    expect(doc.count("pointerdown"), "no listener stays").toBe(0);
    handle.close();
    expect(onClose, "a second close does nothing").toHaveBeenCalledTimes(1);
  });

  it("keeps the pool open after a run when the host asks", () => {
    const { buttons, onRun, onClose } = setup({ closeOnRun: false });
    buttons()[0]?.click();
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not run a disabled action", () => {
    const { buttons, onRun, onClose } = setup();
    buttons()[2]?.click();
    expect(onRun).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Escape and returns the focus", () => {
    const { root, onClose, doc, opener } = setup();
    expect(root.key("Escape").defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(doc.activeElement).toBe(opener);
  });

  it("closes on a press outside, and stays open on a press inside", () => {
    const { buttons, onClose, opener } = setup();
    buttons()[0]?.pointer("pointerdown");
    expect(onClose).not.toHaveBeenCalled();
    opener.pointer("pointerdown");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows the hovered name in the tube, and the target name after the hover", () => {
    const { buttons, tube, doc } = setup();
    buttons()[1]?.dispatch(new FakeEvent("pointerenter"));
    expect(tube()?.textContent).toBe("Layout");
    buttons()[1]?.dispatch(new FakeEvent("pointerleave"));
    expect(tube()?.textContent).toBe("Card");
    doc.activeElement?.dispatch(new FakeEvent("blur"));
    expect(tube()?.textContent).toBe("Card");
  });

  it("shows the name on a long press, and does not run the action", () => {
    const now = vi.spyOn(Date, "now");
    const { buttons, tube, onRun } = setup();
    now.mockReturnValue(1000);
    buttons()[0]?.dispatch(new FakeEvent("pointerdown"));
    buttons()[0]?.dispatch(new FakeEvent("pointerleave"));
    now.mockReturnValue(1800);
    buttons()[0]?.click();
    expect(onRun).not.toHaveBeenCalled();
    expect(tube()?.textContent).toBe("Undo");
    now.mockReturnValue(1900);
    buttons()[0]?.click();
    expect(onRun, "a tap after it runs").toHaveBeenCalledTimes(1);
  });

  it("opens the parent chain, and selects an ancestor", () => {
    const onChain = vi.fn<NonNullable<MountOptions["onChain"]>>();
    const chain = { ancestors: [act("root", { label: "Root" })], target: act("node", { label: "Node" }) };
    const { buttons, labels, onClose } = setup({ chain, onChain });
    expect(labels().at(-1)).toBe("Hierarchy");
    buttons().at(-1)?.click();
    expect(labels()).toEqual(["Back", "Root", "Node"]);
    buttons()[1]?.click();
    expect(onChain).toHaveBeenCalledWith(0, chain.ancestors[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("draws the chain circle and the back circle with the icons and the names of the host", () => {
    const chain = { ancestors: [act("root", { label: "Root" })], target: act("node", { label: "Node" }) };
    const circle = (options: Partial<MountOptions>, kind: "chain" | "back") => {
      const { buttons } = setup({ chain, ...options });
      if (kind === "back") buttons()[1]?.click();
      const drawn = buttons().find((b) => b.className.includes(`is-${kind}`));
      return [drawn?.textContent, drawn?.getAttribute("aria-label")];
    };
    expect(circle({}, "chain")).toEqual(["⑂", "Hierarchy"]);
    expect(circle({ chainIcon: "↥" }, "chain")).toEqual(["↥", "Hierarchy"]);
    expect(circle({ chainLabel: "Parents" }, "chain")).toEqual(["⑂", "Parents"]);
    expect(circle({}, "back")).toEqual(["←", "Back"]);
    expect(circle({ backIcon: "↩" }, "back")).toEqual(["↩", "Back"]);
    expect(circle({ backLabel: "Up" }, "back")).toEqual(["←", "Up"]);
  });

  it("names the circles of a pill face with the names of the host", () => {
    const chain = { ancestors: [], target: act("node", { label: "Node" }) };
    const { buttons, labels } = setup({ chain, chainLabel: "Parents", backLabel: "Up", settings: { style: "pill", hierarchy: "spiral" } });
    expect(labels().at(-1)).toBe("Parents");
    buttons()[1]?.click();
    expect(buttons()[0]?.textContent).toBe("Up");
  });

  it("selects the target in the chain with the index -1", () => {
    const onChain = vi.fn<NonNullable<MountOptions["onChain"]>>();
    const chain = { ancestors: [], target: act("node", { label: "Node" }) };
    const { buttons } = setup({ chain, onChain, settings: { style: "watch", hierarchy: "line" } });
    buttons().at(-1)?.click();
    buttons().at(-1)?.click();
    expect(onChain).toHaveBeenCalledWith(-1, chain.target);
  });

  it("draws the bar as a row of labelled buttons with no tube", () => {
    const { buttons, tube, root } = setup({ settings: { style: "bar", hierarchy: "spiral" } });
    expect(root.className).toBe("context-pool context-pool--bar");
    expect(buttons().map((b) => b.textContent)).toEqual(["Undo", "Layout", "Copy"]);
    expect(buttons()[0]?.style["position"]).toBeUndefined();
    expect(tube()).toBeUndefined();
  });

  it("puts the pill face inside the clicked box, in the flow, and swells the box until the close", () => {
    const { buttons, tube, root, host, handle, onClose } = setup({ settings: { style: "pill", hierarchy: "spiral" } });
    expect(root.className).toBe("context-pool context-pool--pill");
    expect(host.children.at(-1), "the pills go under the content of the box").toBe(root);
    expect(host.getAttribute(SWELL_ATTRIBUTE)).toBe("pill");
    expect(root.style["position"], "in the flow: the browser moves the boxes after it").toBeUndefined();
    expect(root.style["left"]).toBeUndefined();
    expect(tube()).toBeUndefined();
    expect(buttons().map((b) => b.className)).toEqual([
      "context-pool__pill is-action",
      "context-pool__pill is-group",
      "context-pool__pill is-action",
    ]);
    expect(buttons().map((b) => b.textContent)).toEqual(["Undo", "Layout", "Copy"]);
    expect(buttons()[0]?.style["position"]).toBeUndefined();
    handle.close();
    expect(host.getAttribute(SWELL_ATTRIBUTE), "the box goes back to its size").toBeNull();
    expect(host.children).not.toContain(root);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps an earlier value of the swell attribute of the box after the close", () => {
    const doc = new FakeDocument();
    const host = doc.createElement("div");
    doc.body.append(host);
    host.setAttribute(SWELL_ATTRIBUTE, "host-value");
    const handle = mountContextPool(host as unknown as HTMLElement, {
      actions: tree,
      target: "node-1",
      targetName: "Card",
      at: { x: 0, y: 0 },
      settings: { style: "pill", hierarchy: "spiral" },
      onRun: () => undefined,
    });
    expect(host.getAttribute(SWELL_ATTRIBUTE)).toBe("pill");
    handle.close();
    expect(host.getAttribute(SWELL_ATTRIBUTE)).toBe("host-value");
  });

  it("opens a group of the pill face in the same box, with a back pill first", () => {
    const { buttons, labels, root, host } = setup({ settings: { style: "pill", hierarchy: "spiral" } });
    buttons()[1]?.click();
    expect(labels()).toEqual(["Back", "Grid", "Packed"]);
    expect(buttons()[0]?.className).toBe("context-pool__pill is-back");
    expect(buttons()[2]?.className).toBe("context-pool__pill is-action is-current");
    expect(host.children.at(-1)).toBe(root);
    root.key("Backspace");
    expect(labels()).toEqual(["Undo", "Layout", "Copy"]);
  });

  it("puts the icon of the host before the label of a pill, and hides the icon from assistive technology", () => {
    const renderIcon = vi.fn<NonNullable<MountOptions["renderIcon"]>>((target, icon) => {
      target.textContent = `[${icon ?? "-"}]`;
    });
    const { buttons } = setup({ settings: { style: "pill", hierarchy: "spiral" }, renderIcon });
    const first = buttons()[0];
    expect(first?.children.map((c) => c.className)).toEqual(["context-pool__icon", "context-pool__label"]);
    expect(first?.children[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(first?.textContent).toBe("[undo]Undo");
    expect(first?.getAttribute("aria-label"), "the name is the label only").toBe("Undo");
  });

  it("draws the standard style with labels on the round face", () => {
    const { buttons, tube } = setup({ settings: { style: "standard", hierarchy: "spiral" } });
    expect(buttons()[0]?.textContent).toBe("Undo");
    expect(buttons()[0]?.style["position"]).toBe("absolute");
    expect(tube()).toBeDefined();
  });

  it("uses the icon function of the host", () => {
    const renderIcon = vi.fn<NonNullable<MountOptions["renderIcon"]>>((target, icon) => {
      target.textContent = `[${icon ?? "-"}]`;
    });
    const { buttons } = setup({ renderIcon });
    expect(buttons()[0]?.textContent).toBe("[undo]");
    expect(renderIcon).toHaveBeenCalledTimes(3);
  });

  it("draws a new tree on update and keeps the focus", () => {
    const { handle, labels, root, active } = setup();
    root.key("ArrowRight");
    handle.update([act("a", { label: "A" }), act("b", { label: "B" })]);
    expect(labels()).toEqual(["A", "B"]);
    expect(active()).toBe("B");
    handle.close();
    handle.update(tree);
    expect(labels(), "no draw after a close").toEqual(["A", "B"]);
  });

  it("pages a level that does not fit, with a pager button", () => {
    const many = Array.from({ length: 60 }, (_, i) => act(`a${i}`, { label: `A${i}` }));
    const { buttons, labels } = setup({ actions: many, label: "Many" });
    const pager = buttons().at(-1);
    expect(pager?.className).toBe("context-pool__pager");
    expect(pager?.textContent).toBe("1/2");
    const first = labels().length;
    pager?.click();
    expect(buttons().at(-1)?.textContent).toBe("2/2");
    expect(first + labels().length - 2).toBe(60);
    buttons().at(-1)?.click();
    expect(buttons().at(-1)?.textContent).toBe("1/2");
  });

  it("uses the size of the window when the host gives no viewport", () => {
    const { root } = setup({ at: { x: 5000, y: 5000 } });
    const left = Number.parseFloat(root.style["left"] ?? "");
    const width = Number.parseFloat(root.style["width"] ?? "");
    expect(left + width).toBeCloseTo(1000 - 8);
  });
});

describe("the trigger of a pool", () => {
  it("opens on a right-click at the pointer", () => {
    const doc = new FakeDocument();
    const node = doc.createElement("div");
    const open = vi.fn<Parameters<typeof bindTrigger>[1]>();
    bindTrigger(node as unknown as HTMLElement, open);
    const event = node.dispatch(new FakeEvent("contextmenu", { clientX: 3, clientY: 4 }));
    expect(event.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledWith({ x: 3, y: 4 }, event);
  });

  it("opens on a long press of a touch, and a move or a lift cancels it", () => {
    vi.useFakeTimers();
    const doc = new FakeDocument();
    const node = doc.createElement("div");
    const open = vi.fn<Parameters<typeof bindTrigger>[1]>();
    const unbind = bindTrigger(node as unknown as HTMLElement, open, { longPressMs: 500 });
    node.dispatch(new FakeEvent("pointerdown", { pointerType: "mouse", clientX: 0, clientY: 0 }));
    vi.advanceTimersByTime(600);
    expect(open, "a mouse uses the right-click").not.toHaveBeenCalled();
    node.dispatch(new FakeEvent("pointerdown", { pointerType: "touch", clientX: 10, clientY: 10 }));
    node.dispatch(new FakeEvent("pointermove", { clientX: 12, clientY: 11 }));
    vi.advanceTimersByTime(500);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0]?.[0]).toEqual({ x: 10, y: 10 });
    node.dispatch(new FakeEvent("pointerdown", { pointerType: "pen", clientX: 10, clientY: 10 }));
    node.dispatch(new FakeEvent("pointermove", { clientX: 40, clientY: 10 }));
    vi.advanceTimersByTime(600);
    node.dispatch(new FakeEvent("pointerdown", { pointerType: "touch", clientX: 10, clientY: 10 }));
    node.dispatch(new FakeEvent("pointerup"));
    vi.advanceTimersByTime(600);
    expect(open).toHaveBeenCalledTimes(1);
    unbind();
    expect(node.count("contextmenu") + node.count("pointerdown") + node.count("pointermove")).toBe(0);
  });
});

describe("the press rule of a touch or a pen", () => {
  // The rule has three facts, so the eight rows are each possible press.
  const rows: readonly (TouchPress & { readonly opens: boolean })[] = [
    { onText: false, inControl: false, selected: false, opens: true },
    { onText: true, inControl: false, selected: false, opens: false },
    { onText: false, inControl: true, selected: false, opens: true },
    { onText: true, inControl: true, selected: false, opens: true },
    { onText: false, inControl: false, selected: true, opens: false },
    { onText: true, inControl: false, selected: true, opens: false },
    { onText: false, inControl: true, selected: true, opens: false },
    { onText: true, inControl: true, selected: true, opens: false },
  ];

  it.each(rows)("text $onText, control $inControl, selection $selected: opens $opens", ({ opens, ...press }) => {
    expect(touchOpensRing(press)).toBe(opens);
  });

  it("names links and buttons as the controls that keep the ring on their text", () => {
    expect(RING_CONTROLS.split(",")).toEqual(["a[href]", "button", "summary", '[role="button"]', '[role="link"]']);
  });
});
