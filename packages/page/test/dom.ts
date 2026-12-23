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

/** A false media query. A test sets `matches` and sends the event `change`. */
export class FakeMedia {
  matches = false;
  readonly listeners: Set<() => void> = new Set();
  addEventListener(_type: string, listener: () => void): void {
    this.listeners.add(listener);
  }
  removeEventListener(_type: string, listener: () => void): void {
    this.listeners.delete(listener);
  }
  change(matches: boolean): void {
    this.matches = matches;
    for (const listener of this.listeners) listener();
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
  /** The count of the writes to `adoptedStyleSheets`. In a browser, each write starts a new style calculation of the root. */
  sheetWrites = 0;
  private sheets: readonly FakeSheet[] = [];
  textContent = "";
  id = "";
  type = "";
  tabIndex = -1;
  hidden = false;
  constructor(tag: string, owner?: FakeDocument) {
    this.tag = tag;
    this.owner = owner;
  }
  get ownerDocument(): FakeDocument | undefined {
    return this.owner;
  }
  get adoptedStyleSheets(): readonly FakeSheet[] {
    return this.sheets;
  }
  set adoptedStyleSheets(sheets: readonly FakeSheet[]) {
    this.sheets = sheets;
    this.sheetWrites += 1;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  /** This function gives the preload links of the head. It is the one query of the runtime. */
  querySelectorAll(_selector: string): FakeNode[] {
    return this.children.filter((child) => child.tag === "link");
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
      stopPropagation: () => undefined,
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
  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((l) => l !== listener));
  }
  /** This getter tells if the node is in the body of its document. It does not look through a shadow root. */
  get isConnected(): boolean {
    return this.owner?.body.contains(this) === true;
  }
  contains(node: FakeNode): boolean {
    return node === this || (node.parent !== undefined && this.contains(node.parent));
  }
  click(): void {
    this.dispatch("click", {});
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
  readonly documentElement: FakeNode = new FakeNode("html", this);
  readonly head: FakeNode = new FakeNode("head", this);
  readonly body: FakeNode = new FakeNode("body", this);
  /** The custom properties of the page, and its `color-scheme`. */
  readonly tokens: Map<string, string> = new Map();
  colorScheme = "light";
  readonly media: Map<string, FakeMedia> = new Map();
  /** The mutation observers that observe a node. A test runs them after a change of an attribute. */
  readonly mutations: Set<() => void> = new Set();
  readonly sheets: FakeSheet[] = [];
  adoptedStyleSheets: readonly FakeSheet[] = [];
  activeElement: FakeNode | null = null;
  /** The resize observers that observe a node. */
  readonly observers: Set<FakeResizeObserver> = new Set();
  readonly defaultView: {
    readonly CSSStyleSheet: new () => FakeSheet;
    readonly ResizeObserver: new (run: () => void) => FakeResizeObserver;
    readonly MutationObserver: new (run: () => void) => { observe(): void; disconnect(): void };
    readonly matchMedia: (query: string) => FakeMedia;
    readonly getComputedStyle: (node: FakeNode) => { readonly direction: string; readonly colorScheme: string; getPropertyValue(name: string): string };
    readonly Document: typeof FakeDocument;
    readonly ShadowRoot: typeof FakeShadowRoot;
  };
  constructor() {
    const { sheets, observers, mutations, media, tokens } = this;
    const colorScheme = (): string => this.colorScheme;
    this.defaultView = {
      Document: FakeDocument,
      ShadowRoot: FakeShadowRoot,
      getComputedStyle: (node) => ({ direction: node.direction(), colorScheme: colorScheme(), getPropertyValue: (name) => tokens.get(name) ?? "" }),
      matchMedia: (query) => {
        const found = media.get(query) ?? new FakeMedia();
        media.set(query, found);
        return found;
      },
      MutationObserver: class {
        private readonly run: () => void;
        constructor(run: () => void) {
          this.run = run;
        }
        observe(): void {
          mutations.add(this.run);
        }
        disconnect(): void {
          mutations.delete(this.run);
        }
      },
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
  /** The listeners of the document go to its root node. */
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.documentElement.addEventListener(type, listener);
  }
  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.documentElement.removeEventListener(type, listener);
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
