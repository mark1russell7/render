# @mark1russell7/render-context-pool

[![npm](https://img.shields.io/npm/v/@mark1russell7/render-context-pool?color=2346c4)](https://www.npmjs.com/package/@mark1russell7/render-context-pool) [![CI](https://github.com/mark1russell7/render/actions/workflows/ci.yml/badge.svg)](https://github.com/mark1russell7/render/actions/workflows/ci.yml) [![license: MIT](https://img.shields.io/badge/license-MIT-2346c4)](https://github.com/mark1russell7/render/blob/main/LICENSE)

A context pool is the action ring of a node. A right-click or a long press on a node opens a round face of icon circles with the actions of that node. A group circle opens a nested ring with a back circle. The ring marks the current choice. The tube in the centre shows the name of the hovered circle. One circle shows the parent chain of the node as a spiral or as a line.

The core is pure data and pure functions, with no framework and no DOM. The entry `/dom` is a small shell that draws the ring into an element.

```sh
npm i @mark1russell7/render-context-pool
```

## The core

```ts
import { closedPool, faceView, levelItems, openPool, popLevel, pushGroup, type ContextAction } from "@mark1russell7/render-context-pool";

const actions: ContextAction[] = [
  { id: "copy", label: "Copy", icon: "content_copy" },
  {
    id: "layout",
    label: "Layout",
    icon: "dashboard",
    children: [
      { id: "grid", label: "Grid", current: true },
      { id: "packed", label: "Packed" },
    ],
  },
];

let state = openPool(closedPool, "node-7"); // the top level of the node
state = pushGroup(state, actions, "layout"); // the nested level of the group
levelItems(actions, state).map((i) => i.key); // ["back", "grid", "packed"]
faceView(actions, state).circles; // the place and the size of each circle
state = popLevel(state); // the top level again
```

The parts of the core:

- **Actions.** A `ContextAction` is plain data: an id, a label, an icon, children, `current` and `disabled`. The host maps the id of an action to its run. `levelOf`, `actionAt` and `walkActions` walk the tree.
- **The open level.** `openPool`, `pushGroup`, `popLevel`, `openChain` and `closePool` are a pure state machine. A new target starts at the top level. A function that changes nothing gives the same state object.
- **The items.** `levelItems` gives the circles of the current level, with the back circle first in a nested level. `tubeText` gives the text of the tube. `chainItems` gives the parent chain.
- **The geometry.** `ringPlaces`, `ringCapacity` and `ringSlots` put circles on rings, with the overflow in a second ring and then on pages. `honeycombPlaces` and `poolLayout` pack circles as a honeycomb. `spiralLayout` and `lineLayout` lay the parent chain. `clampCentre` keeps the face in the viewport.
- **The settings.** The style is `watch` (the default), `bar`, `standard` or `pill`. The hierarchy mode is `spiral` (the default) or `line`. `parseSettings` gives a `Result` of `@mark1russell7/optional`. `settingsOf` does not fail at any time.
- **The view.** `faceView` gives the place and the size of each circle, the tube and the back circle of the current level. A shell of any framework draws it.
- **The pill block.** `pillLayout` puts the items of a level in rows of pills, in their order. The host gives the text widths. `swellRect` gives the box of the node with the block under its content.
- **The room.** A `Room` policy makes room for the swelled box. The core has `overlayRoom`: the box goes above the layout, and no other box moves. `roomMeasures` gives the moved boxes, the move distance and the overlap of a room.

```ts
import { overlayRoom, pillLayout, roomMeasures, swellRect } from "@mark1russell7/render-context-pool";

const block = pillLayout(levelItems(actions, state), { maxWidth: 240, measure: (label) => label.length * 7 });
const wanted = swellRect(nodeBox, block.size); // the box of the node, with the pills under its content
const room = overlayRoom(layoutBoxes, "node-7", wanted, viewportBox);
roomMeasures(layoutBoxes, "node-7", room); // { moved: 0, distance: 0, overlap: ... }
```

## The DOM shell

```ts
import { bindTrigger, mountContextPool } from "@mark1russell7/render-context-pool/dom";

bindTrigger(nodeElement, (at) => {
  mountContextPool(document.body, {
    actions,
    target: "node-7",
    targetName: "Card",
    at,
    onRun: (action) => run(action.id),
  });
});
```

The shell draws each circle as a button with an accessible name. The arrows move the focus, `Enter` starts the action of the focused circle, `Backspace` goes back one level and `Escape` closes the pool. A click outside also closes it. On close, the focus goes back to the element that had it before.

The options `chainIcon` and `chainLabel` set the icon and the name of the chain circle. The options `backIcon` and `backLabel` do this for the back circle. The defaults are the glyphs `⑂` and `←` with the names `Hierarchy` and `Back`. `faceView` takes the same four options.

With the style `pill`, the pool goes inside the container, in the flow of the page, under the content of the container. Thus the container is the clicked box. It grows to hold the pills, and the browser moves the boxes after it. Until the close, the container has the attribute `data-context-pool="pill"` (`SWELL_ATTRIBUTE`), so the host can style the swelled box.

```ts
bindTrigger(card, (at) => {
  mountContextPool(card, { actions, target: "node-7", targetName: "Card", at, settings: { style: "pill", hierarchy: "spiral" }, onRun });
});
```

A host that places its own boxes, for example a canvas, uses `pillLayout`, `swellRect` and a `Room` policy in place of the DOM flow.

### A long press on text

On a phone, a long press on text usually selects the text. `touchOpensRing` keeps that selection. It tells if a long press of a touch or a pen opens the ring:

- A press off the text opens the ring.
- A press in a control opens the ring, also on its text. `RING_CONTROLS` is the selector of the controls: links, buttons and `summary`.
- A press on other text does not open the ring, so the reader can copy the text.
- A text selection that is not empty stops the ring.

`bindTrigger` opens on each long press and does not use this rule. A host with text in its nodes listens for the press itself:

```ts
import { RING_CONTROLS, touchOpensRing } from "@mark1russell7/render-context-pool/dom";

const opens = touchOpensRing({
  onText, // the host finds if the point is on a character
  inControl: target.closest(RING_CONTROLS) !== null,
  selected: document.getSelection()?.isCollapsed === false,
});
```

## More

- [The site](https://mark1russell7.github.io/render/): the guide, live demos and the viewer.
- [The repository](https://github.com/mark1russell7/render): the source and the tests.

The package is ESM, has TypeScript declarations, and works in Node.js 22.12 or later and in browsers. The license is MIT.
