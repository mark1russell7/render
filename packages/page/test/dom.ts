// A small false DOM for the unit tests of the mount, so that they need no browser. It has only the parts that the
// runtime uses. The browser tests in `e2e/` use the DOM of three browsers.

/** A false style: the properties by name. As in a browser, a value with a bad token changes nothing. */
export class FakeStyle {
  readonly values: Map<string, string> = new Map();
  cssText = "";
  setProperty(name: string, value: string): void {
    if (!/[{};]/u.test(value)) this.values.set(name, value);
  }
}

/** A false constructed style sheet, with one rule. */
export class FakeSheet {
  text = "";
  writes = 0;
  cssRules: { readonly style: FakeStyle }[] = [];
  replaceSync(text: string): void {
    this.text = text;
    this.writes += 1;
    this.cssRules = [{ style: new FakeStyle() }];
  }
}

/** A false event: only the parts that the runtime reads. */
export interface FakeEvent {
  readonly key?: string;
  readonly target?: FakeNode;
  readonly path?: readonly FakeNode[];
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly shiftKey?: boolean;
  prevented?: boolean;
}

/** A false node with children: an element, a text or a shadow root. */
export class FakeNode {
  readonly tag: string;
  readonly owner: FakeDocument | undefined;
  readonly attributes: Map<string, string> = new Map();
  readonly listeners: Map<string, ((event: unknown) => void)[]> = new Map();
  readonly style = new FakeStyle();
  children: FakeNode[] = [];
  parent: FakeNode | undefined;
  shadowRoot: FakeNode | undefined;
  adoptedStyleSheets: readonly FakeSheet[] = [];
  textContent = "";
  id = "";
  type = "";
  tabIndex = -1;
  hidden = false;
  constructor(tag: string, owner?: FakeDocument) {
    this.tag = tag;
    this.owner = owner;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  attachShadow(): FakeNode {
    if (this.shadowRoot !== undefined) throw new Error("the element has a shadow root");
    this.shadowRoot = new FakeShadowRoot(this.owner);
    return this.shadowRoot;
  }
  append(...children: FakeNode[]): void {
    for (const child of children) {
      child.remove();
      child.parent = this;
      this.children.push(child);
    }
  }
  replaceChildren(...children: FakeNode[]): void {
    for (const child of this.children) child.remove();
    this.append(...children);
  }
  /** This function gives the shadow root or the document of the node, or the top node when the node is not in them. */
  getRootNode(): FakeNode | FakeDocument {
    const top = this.parent === undefined ? this : this.parent.getRootNode();
    if (!(top instanceof FakeNode)) return top;
    if (top.owner !== undefined && top === top.owner.body) return top.owner;
    return top;
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  /** This function sends an event to the listeners of this node. The path of the event starts at its target. */
  dispatch(type: string, event: FakeEvent): FakeEvent {
    const path = event.path ?? (event.target === undefined ? [this] : [event.target]);
    const full = {
      ...event,
      composedPath: () => path,
      preventDefault: () => {
        full.prevented = true;
      },
    };
    for (const listener of this.listeners.get(type) ?? []) listener(full);
    return full;
  }
  /** This function gives the direction of the node: the `dir` attribute of the node or of its nearest parent. */
  direction(): string {
    return this.attributes.get("dir") ?? this.parent?.direction() ?? "ltr";
  }
  focus(): void {
    if (this.owner !== undefined) this.owner.activeElement = this;
  }
  remove(): void {
    if (this.parent !== undefined) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = undefined;
  }
}

/** A false shadow root. */
export class FakeShadowRoot extends FakeNode {
  constructor(owner?: FakeDocument) {
    super("#shadow-root", owner);
  }
}

/** A false resize observer. It runs its callback only when a test calls `resize` of the document. */
export class FakeResizeObserver {
  readonly observed: Set<FakeNode> = new Set();
  private readonly run: () => void;
  private readonly all: Set<FakeResizeObserver>;
  constructor(run: () => void, all: Set<FakeResizeObserver>) {
    this.run = run;
    this.all = all;
  }
  observe(node: FakeNode): void {
    this.observed.add(node);
    this.all.add(this);
  }
  disconnect(): void {
    this.observed.clear();
    this.all.delete(this);
  }
  notify(): void {
    this.run();
  }
}

/** A false document, with the count of the style sheets that it made. */
export class FakeDocument {
  readonly body: FakeNode = new FakeNode("body", this);
  readonly sheets: FakeSheet[] = [];
  adoptedStyleSheets: readonly FakeSheet[] = [];
  activeElement: FakeNode | undefined;
  /** The resize observers that observe a node. */
  readonly observers: Set<FakeResizeObserver> = new Set();
  readonly defaultView: {
    readonly CSSStyleSheet: new () => FakeSheet;
    readonly ResizeObserver: new (run: () => void) => FakeResizeObserver;
    readonly getComputedStyle: (node: FakeNode) => { readonly direction: string };
    readonly Document: typeof FakeDocument;
    readonly ShadowRoot: typeof FakeShadowRoot;
  };
  constructor() {
    const { sheets, observers } = this;
    this.defaultView = {
      Document: FakeDocument,
      ShadowRoot: FakeShadowRoot,
      getComputedStyle: (node) => ({ direction: node.direction() }),
      ResizeObserver: class extends FakeResizeObserver {
        constructor(run: () => void) {
          super(run, observers);
        }
      },
      CSSStyleSheet: class extends FakeSheet {
        constructor() {
          super();
          sheets.push(this);
        }
      },
    };
  }
  /** This function runs each resize observer, as a browser does after a change of a box. */
  resize(): void {
    this.observers.forEach((observer) => observer.notify());
  }
  createElement(tag: string): FakeNode {
    return new FakeNode(tag, this);
  }
  createTextNode(text: string): FakeNode {
    const node = new FakeNode("#text", this);
    node.textContent = text;
    return node;
  }
}

/** This function counts a node, its children and the nodes of each shadow root in it. */
export function countNodes(node: FakeNode): number {
  return 1 + [...node.children, ...(node.shadowRoot === undefined ? [] : [node.shadowRoot])].reduce((sum, child) => sum + countNodes(child), 0);
}
