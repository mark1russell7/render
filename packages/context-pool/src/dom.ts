// A small shell with no framework: it draws a context pool into an element from the core, and it handles the
// keyboard, the focus, the hover and a click outside. It uses only the DOM of the container's document.
import type { ActionPath, ContextAction } from "./actions.ts";
import { type Point, type Size, clampCentre } from "./geometry.ts";
import { type ChainEntry, type PoolCircleNames, circleNames, isLongPress, tubeText } from "./items.ts";
import type { PoolSettings } from "./settings.ts";
import {
  type PoolState,
  closePool,
  closedPool,
  openChain,
  openPool,
  poolLevel,
  popLevel,
  pushGroup,
} from "./state.ts";
import { type FaceCircle, type PoolChain, faceView } from "./view.ts";

/** The options of `mountContextPool`. */
export interface MountOptions extends PoolCircleNames {
  /** The action tree of the target. */
  readonly actions: readonly ContextAction[];
  /** The target: the node that the pool acts on. */
  readonly target: unknown;
  /** The name of the target. The tube shows it when no circle has the hover. */
  readonly targetName: string;
  /** The point of the pointer in the viewport. The face opens with its centre at this point. */
  readonly at: Point;
  readonly settings?: PoolSettings;
  /** The parent chain of the target. With a chain, the top level shows the chain circle. */
  readonly chain?: PoolChain;
  /** This function starts an action. The host maps the id of the action to its operation. */
  readonly onRun: (action: ContextAction, path: ActionPath) => void;
  /** This function selects an ancestor of the chain. The target has the index -1. */
  readonly onChain?: (index: number, entry: ChainEntry) => void;
  /** This function tells the host that the pool closed. */
  readonly onClose?: () => void;
  /** This function draws an icon into a circle. The default writes the icon name, or the first letter of the label. */
  readonly renderIcon?: (target: HTMLElement, icon: string | undefined, label: string) => void;
  /** The size of the viewport. The default is the size of the window of the document. */
  readonly viewport?: Size;
  /** False to keep the pool open after a run. The default is true. */
  readonly closeOnRun?: boolean;
  /** The accessible name of the pool. The default is `Actions of <target name>`. */
  readonly label?: string;
  /** The space between the face and each edge of the viewport. The default is 8. */
  readonly margin?: number;
}

/** The handle of a mounted context pool. */
export interface ContextPoolHandle {
  /** The root element of the pool. */
  readonly element: HTMLElement;
  /** This function gives the current state. */
  state(): PoolState;
  /** This function sets a new action tree, for example after a run changed the current choice. */
  update(actions: readonly ContextAction[]): void;
  /** This function closes the pool, removes its element and moves the focus back. A second call does nothing. */
  close(): void;
}

/** The keys that move the focus. */
const MOVES: Readonly<Record<string, number | "first" | "last">> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
  Home: "first",
  End: "last",
};

/**
 * This function gives the index of the focus after a key. The arrows move round the ring and wrap. `Home` and `End`
 * go to the first and the last circle. Another key gives `undefined`.
 */
export function focusAfter(index: number, count: number, key: string): number | undefined {
  const move = MOVES[key];
  if (move === undefined || count <= 0) return undefined;
  if (move === "first") return 0;
  if (move === "last") return count - 1;
  const from = index < 0 ? (move > 0 ? -1 : 0) : index;
  return (((from + move) % count) + count) % count;
}

/** The default icon: the icon name, or the first letter of the label. */
const defaultIcon = (target: HTMLElement, icon: string | undefined, label: string): void => {
  target.textContent = icon ?? label.slice(0, 1).toUpperCase();
};

/** The attribute that the shell sets on the container of an open pill face. Its value is `pill`. */
export const SWELL_ATTRIBUTE = "data-context-pool";

/**
 * This function opens a context pool in `container`. The pool closes on `Escape`, on a click outside and after a run.
 * On close, the focus goes back to the element that had it before the open.
 *
 * The style `pill` puts the pool inside `container`, in the flow of the page, under the content of the container. Thus
 * the container is the clicked box: it grows to hold the pills, and the browser moves the boxes after it. The container
 * gets the attribute `data-context-pool="pill"` until the close, so the host styles the swelled box.
 */
export function mountContextPool(container: HTMLElement, options: MountOptions): ContextPoolHandle {
  const doc = container.ownerDocument;
  const returnFocus = doc.activeElement as HTMLElement | null;
  const renderIcon = options.renderIcon ?? defaultIcon;
  const style = options.settings?.style ?? "watch";
  let actions = options.actions;
  let state: PoolState = openPool(closedPool, options.target);
  let page = 0;
  let hover: string | undefined;
  let pressedAt: number | undefined;
  let buttons: HTMLButtonElement[] = [];
  let closed = false;

  const root = doc.createElement("div");
  const inFlow = style === "pill";
  root.className = `context-pool context-pool--${style}`;
  root.setAttribute("role", "menu");
  root.setAttribute("aria-label", options.label ?? `Actions of ${options.targetName}`);
  if (!inFlow) root.style.position = "fixed";
  const swellBefore = container.getAttribute(SWELL_ATTRIBUTE);
  const tube = doc.createElement("div");
  tube.className = "context-pool__tube";
  tube.setAttribute("aria-live", "polite");

  const showTube = (): void => {
    tube.textContent = tubeText(hover, poolLevel(actions, state), options.targetName);
  };

  const activate = (circle: FaceCircle): void => {
    if (circle.disabled) return;
    if (circle.kind === "back") {
      state = popLevel(state);
      page = 0;
    } else if (circle.kind === "group" && circle.action !== undefined) {
      state = pushGroup(state, actions, circle.action.id);
      page = 0;
    } else if (circle.kind === "chain") {
      state = openChain(state);
      page = 0;
    } else if (circle.kind === "ancestor" && options.chain !== undefined) {
      const index = circle.chainIndex ?? -1;
      const entry = index < 0 ? options.chain.target : options.chain.ancestors[index];
      if (entry !== undefined) options.onChain?.(index, entry);
      close();
      return;
    } else if (circle.action !== undefined) {
      options.onRun(circle.action, state.path);
      if (options.closeOnRun ?? true) {
        close();
        return;
      }
    }
    hover = undefined;
    draw(-1);
  };

  const leave = (): void => {
    hover = undefined;
    showTube();
  };

  const button = (circle: FaceCircle, side: number): HTMLButtonElement => {
    const b = doc.createElement("button");
    b.type = "button";
    const part = inFlow ? "pill" : "circle";
    b.className = `context-pool__${part} is-${circle.kind}${circle.current ? " is-current" : ""}`;
    b.setAttribute("role", "menuitem");
    b.setAttribute("aria-label", circle.label);
    b.setAttribute("tabindex", "-1");
    if (circle.kind === "group" || circle.kind === "chain") b.setAttribute("aria-haspopup", "menu");
    if (circle.current) b.setAttribute("aria-current", "true");
    if (circle.disabled) b.setAttribute("aria-disabled", "true");
    if (inFlow) pillContent(b, circle);
    else if (style === "bar" || style === "standard") b.textContent = circle.label;
    else renderIcon(b, circle.icon, circle.label);
    if (side > 0) {
      b.style.position = "absolute";
      b.style.width = `${circle.size}px`;
      b.style.height = `${circle.size}px`;
      b.style.left = `${side / 2 + circle.x - circle.size / 2}px`;
      b.style.top = `${side / 2 + circle.y - circle.size / 2}px`;
    }
    const enter = (): void => {
      hover = circle.label;
      showTube();
    };
    b.addEventListener("pointerenter", enter);
    b.addEventListener("focus", enter);
    b.addEventListener("pointerleave", leave);
    b.addEventListener("blur", leave);
    b.addEventListener("pointerdown", () => {
      pressedAt = Date.now();
    });
    b.addEventListener("click", () => {
      const long = isLongPress(pressedAt, Date.now());
      pressedAt = undefined;
      // A long press only shows the name in the tube.
      if (long) enter();
      else activate(circle);
    });
    return b;
  };

  /** A pill holds its label. With the icon function of the host, an icon goes before the label. */
  const pillContent = (b: HTMLButtonElement, circle: FaceCircle): void => {
    const text = doc.createElement("span");
    text.className = "context-pool__label";
    text.textContent = circle.label;
    if (options.renderIcon === undefined) {
      b.append(text);
      return;
    }
    const icon = doc.createElement("span");
    icon.className = "context-pool__icon";
    icon.setAttribute("aria-hidden", "true");
    options.renderIcon(icon, circle.icon, circle.label);
    b.append(icon, text);
  };

  const pager = (pages: number, side: number): HTMLButtonElement => {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "context-pool__pager";
    b.setAttribute("role", "menuitem");
    b.setAttribute("tabindex", "-1");
    b.setAttribute("aria-label", `Page ${page + 1} of ${pages}: next page`);
    b.textContent = `${page + 1}/${pages}`;
    if (side > 0) {
      b.style.position = "absolute";
      b.style.right = "0px";
      b.style.bottom = "0px";
    }
    b.addEventListener("click", () => {
      page = (page + 1) % pages;
      draw(buttons.length - 1);
    });
    return b;
  };

  /** This function draws the current level, and gives the focus to the button at `focusIndex`. */
  function draw(focusIndex: number): void {
    const view = faceView(actions, state, {
      ...(options.settings === undefined ? {} : { settings: options.settings }),
      ...(options.chain === undefined ? {} : { chain: options.chain }),
      ...circleNames(options),
      page,
    });
    page = view.page;
    const side = view.side;
    const viewport = options.viewport ?? {
      width: doc.defaultView?.innerWidth ?? 0,
      height: doc.defaultView?.innerHeight ?? 0,
    };
    if (!inFlow) {
      const box = side > 0 ? { width: side, height: side } : { width: 0, height: 0 };
      const centre = clampCentre(options.at, box, viewport, options.margin ?? 8);
      root.style.left = `${centre.x - box.width / 2}px`;
      root.style.top = `${centre.y - box.height / 2}px`;
    }
    if (side > 0) {
      root.style.width = `${side}px`;
      root.style.height = `${side}px`;
      tube.style.position = "absolute";
      tube.style.width = `${view.tube.width}px`;
      tube.style.left = `${side / 2 + view.tube.x - view.tube.width / 2}px`;
      tube.style.top = `${side / 2 + view.tube.y}px`;
      tube.style.transform = "translateY(-50%)";
    }
    const circles = view.back === undefined ? [...view.circles] : [view.back, ...view.circles];
    buttons = circles.map((c) => button(c, side));
    if (view.pages > 1) buttons.push(pager(view.pages, side));
    root.replaceChildren(...(side > 0 ? [tube] : []), ...buttons);
    showTube();
    const current = view.circles.findIndex((c) => c.current);
    const start = focusIndex >= 0 ? focusIndex : current >= 0 ? current + (view.back === undefined ? 0 : 1) : 0;
    buttons[Math.min(start, buttons.length - 1)]?.focus();
  }

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    const index = buttons.findIndex((b) => b === doc.activeElement);
    if (event.key === "Enter") {
      const focused = buttons[index];
      if (focused === undefined) return;
      event.preventDefault();
      focused.click();
      return;
    }
    if (event.key === "Backspace" && state.path.length > 0) {
      event.preventDefault();
      state = popLevel(state);
      page = 0;
      hover = undefined;
      draw(-1);
      return;
    }
    const next = focusAfter(index, buttons.length, event.key);
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus();
  };

  const onOutside = (event: Event): void => {
    const node = event.target as Node | null;
    if (node !== null && root.contains(node)) return;
    close();
  };

  function close(): void {
    if (closed) return;
    closed = true;
    state = closePool(state);
    root.removeEventListener("keydown", onKey);
    doc.removeEventListener("pointerdown", onOutside, true);
    root.remove();
    if (inFlow) {
      if (swellBefore === null) container.removeAttribute(SWELL_ATTRIBUTE);
      else container.setAttribute(SWELL_ATTRIBUTE, swellBefore);
    }
    if (returnFocus !== null && returnFocus.isConnected && typeof returnFocus.focus === "function") returnFocus.focus();
    options.onClose?.();
  }

  root.addEventListener("keydown", onKey);
  doc.addEventListener("pointerdown", onOutside, true);
  if (inFlow) container.setAttribute(SWELL_ATTRIBUTE, "pill");
  container.append(root);
  draw(-1);

  return {
    element: root,
    state: () => state,
    update(next: readonly ContextAction[]): void {
      if (closed) return;
      actions = next;
      const index = buttons.findIndex((b) => b === doc.activeElement);
      draw(index);
    },
    close,
  };
}

/** The facts of a long press of a touch or a pen. They tell the ring from the text selection of the browser. */
export interface TouchPress {
  /** The press is on a character of text, not on a space or the padding of a box. */
  readonly onText: boolean;
  /** The press is in a link, a button or the head of a row: a control, not text to copy. */
  readonly inControl: boolean;
  /** The page has a text selection that is not empty. */
  readonly selected: boolean;
}

/**
 * This function tells if a long press of a touch or a pen opens the ring.
 * A long press on text selects the text, as on each other page of a phone. A press on a control or off the text opens the ring.
 * A selection that the browser started stops the ring too.
 */
export const touchOpensRing = (press: TouchPress): boolean => !press.selected && (press.inControl || !press.onText);

/** The selector of the controls in which a long press opens the ring, also on text. */
export const RING_CONTROLS = 'a[href],button,summary,[role="button"],[role="link"]';

/** The options of `bindTrigger`. */
export interface TriggerOptions {
  /** The time of a long press in milliseconds. The default is 650. */
  readonly longPressMs?: number;
  /** The travel in pixels that cancels a long press. The default is 8. */
  readonly slop?: number;
}

/**
 * This function opens a pool on a right-click or on a long press of a touch or a pen. It uses `open` with the point
 * in the viewport. It gives a function that removes the listeners.
 */
export function bindTrigger(
  element: HTMLElement,
  open: (at: Point, event: Event) => void,
  options: TriggerOptions = {},
): () => void {
  const wait = options.longPressMs ?? 650;
  const slop = options.slop ?? 8;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start: Point | undefined;
  const cancel = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    start = undefined;
  };
  const onMenu = (event: MouseEvent): void => {
    event.preventDefault();
    cancel();
    open({ x: event.clientX, y: event.clientY }, event);
  };
  const onDown = (event: PointerEvent): void => {
    if (event.pointerType === "mouse") return;
    cancel();
    const at = { x: event.clientX, y: event.clientY };
    start = at;
    timer = setTimeout(() => {
      timer = undefined;
      start = undefined;
      open(at, event);
    }, wait);
  };
  const onMove = (event: PointerEvent): void => {
    if (start !== undefined && Math.hypot(event.clientX - start.x, event.clientY - start.y) > slop) cancel();
  };
  element.addEventListener("contextmenu", onMenu);
  element.addEventListener("pointerdown", onDown);
  element.addEventListener("pointermove", onMove);
  element.addEventListener("pointerup", cancel);
  element.addEventListener("pointercancel", cancel);
  return () => {
    cancel();
    element.removeEventListener("contextmenu", onMenu);
    element.removeEventListener("pointerdown", onDown);
    element.removeEventListener("pointermove", onMove);
    element.removeEventListener("pointerup", cancel);
    element.removeEventListener("pointercancel", cancel);
  };
}
