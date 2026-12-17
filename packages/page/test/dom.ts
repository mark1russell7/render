// A small false DOM for the unit tests of the mount, so that they need no browser. It has only the parts that the
// runtime uses. The browser tests in `e2e/` use the DOM of three browsers.

/** A false style: the properties by name. As in a browser, a value with a bad token changes nothing. */
export class FakeStyle {
  readonly values: Map<string, string> = new Map();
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

/** A false node with children: an element or a shadow root. */
export class FakeNode {
  readonly tag: string;
  readonly attributes: Map<string, string> = new Map();
  children: FakeNode[] = [];
  parent: FakeNode | undefined;
  shadowRoot: FakeNode | undefined;
  adoptedStyleSheets: readonly FakeSheet[] = [];
  textContent = "";
  constructor(tag: string) {
    this.tag = tag;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  attachShadow(): FakeNode {
    if (this.shadowRoot !== undefined) throw new Error("the element has a shadow root");
    this.shadowRoot = new FakeNode("#shadow-root");
    return this.shadowRoot;
  }
  append(child: FakeNode): void {
    child.remove();
    child.parent = this;
    this.children.push(child);
  }
  replaceChildren(): void {
    for (const child of this.children) child.remove();
  }
  remove(): void {
    if (this.parent !== undefined) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = undefined;
  }
}

/** A false document, with the count of the style sheets that it made. */
export class FakeDocument {
  readonly body = new FakeNode("body");
  readonly sheets: FakeSheet[] = [];
  readonly defaultView: { readonly CSSStyleSheet: new () => FakeSheet };
  constructor() {
    const { sheets } = this;
    this.defaultView = {
      CSSStyleSheet: class extends FakeSheet {
        constructor() {
          super();
          sheets.push(this);
        }
      },
    };
  }
  createElement(tag: string): FakeNode {
    return new FakeNode(tag);
  }
}

/** This function counts a node, its children and the nodes of each shadow root in it. */
export function countNodes(node: FakeNode): number {
  return 1 + [...node.children, ...(node.shadowRoot === undefined ? [] : [node.shadowRoot])].reduce((sum, child) => sum + countNodes(child), 0);
}
