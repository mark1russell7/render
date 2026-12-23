# @mark1russell7/render-node

[![npm](https://img.shields.io/npm/v/@mark1russell7/render-node?color=2346c4)](https://www.npmjs.com/package/@mark1russell7/render-node) [![CI](https://github.com/mark1russell7/render/actions/workflows/ci.yml/badge.svg)](https://github.com/mark1russell7/render/actions/workflows/ci.yml) [![license: MIT](https://img.shields.io/badge/license-MIT-2346c4)](https://github.com/mark1russell7/render/blob/main/LICENSE)

The reactive store of render. Each value is a node with an expression, a coeval document. One write starts one epoch. The store evaluates each reader of the node in topological order, and it stops at each value that does not change.

```sh
npm i @mark1russell7/render-node @mark1russell7/render-dsl @mark1russell7/render-splay
```

```ts
import { app, lit, ref } from "@mark1russell7/render-dsl";
import { addNode, batch, nodeStore, readValue, setValue } from "@mark1russell7/render-node";
import { standardOps } from "@mark1russell7/render-splay";

const store = nodeStore({ ops: standardOps });
addNode(store, lit(2), "w");
addNode(store, lit(4), "h");
addNode(store, app("*", ref("w"), ref("h")), "area");

setValue(store, "w", 3);
readValue(store, "area"); // { tag: "some", value: 12 }
store.epochStats; // the nodes that the write evaluated and changed

// A batch makes many writes one epoch
batch(store, () => {
  setValue(store, "w", 5);
  setValue(store, "h", 5);
});
```

A node can be a container of named slots, and a reference reads through the slots. The `NodeOps` of a store (`splash`, `flow`, `deref` and `targets`) are its extension points.

The kernel of [coeval](https://github.com/mark1russell7/coeval) compiles the expression of a node one time, at each write. Each epoch evaluates the plan. The store is the host thing of the root `world`. The kernel gives it each path in one call, and the `deref` op of the store answers. The reads of a node are its free `world` references (`refsOf` of the kernel, `readsOf`). A store value is data, thus a value with the shape of a reference stays a value.

## The store of plain data

```ts
import { lit, record, ref } from "@mark1russell7/render-dsl";
import { addNode, plainStore } from "@mark1russell7/render-node/plain";

const store = plainStore();
addNode(store, lit(2), "w");
addNode(store, record({ width: ref("w") }), "size"); // { width: 2 }, and it follows w
```

The entry `/plain` has the same store with no evaluator. Its expressions are literals, references and records of them. Another expression throws an error that names `nodeStore`. Use it on a page that evaluates no formula: the evaluator is approximately 30 kB of compressed code. A property test compares each value and each epoch with `nodeStore`.

## The signals of a host

```ts
import { computed, ownedEffect, signal } from "@mark1russell7/render-node/signals/preact";

const width = signal(2);
const height = signal(4);
const area = computed(() => width() * height());

const run = ownedEffect(() => console.info(area())); // 8
width.set(3); // 12
run.destroy();
```

The entries `/signals/angular` and `/signals/preact` have one interface: `signal`, `computed`, `effect`, `ownedEffect`, `untracked`, `isSignal` and `bindEffectRoot`. Thus code with no framework runs in the one reactive graph of its host.

- `/signals/angular` gives the signals of `@angular/core`. `/signals/preact` gives the ones of `@preact/signals-core`, for React, Svelte or a page with no framework.
- Install the library of the entry that you use. Each one is an optional peer dependency, and the other entries of this package import neither.
- The build of the host selects the entry, for example with an alias or with the `paths` of TypeScript.
- The boot of an Angular app calls `bindEffectRoot` with its root injector. Before that call, `ownedEffect` throws an error.

One contract test runs on both entries. These differences stay:

| Case | `/signals/angular` | `/signals/preact` |
|---|---|---|
| The first pass of an effect | At the next flush of Angular | In the call that starts the effect |
| Two writes of one action | One pass | Two passes, and the last one sees both writes |
| A computed with an equal result | Its readers do not run again | Its readers run again, and they get the same reference |

## More

- [The site](https://mark1russell7.github.io/render/): the guide, live demos and the viewer.
- [The API reference](https://mark1russell7.github.io/render/reference/api/): the exports of each package.
- [The repository](https://github.com/mark1russell7/render): the source, the tests and the review of each known defect.

Each package of render is ESM, has TypeScript declarations, and works in Node.js 22.12 or later and in browsers. The license is MIT.
