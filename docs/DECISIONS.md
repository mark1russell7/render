# Architecture decisions

This log records each architecture decision of render: the question, the decision and the reason. AD-1 to AD-15 come from the July roadmap. AD-16 and later come from the review of October 2026 ([`REVIEW.md`](./REVIEW.md)).

## AD-1: A branch for the roadmap

The July roadmap changed the engine in many phases. All its work went to the branch `roadmap`, and the merge to `main` was the decision of the owner. Thus `main` stayed known-good.

## AD-2: A write changes the expression

`setValue` writes `lit(value)` as the expression of the node. A write to a derived node makes it an input node, like a value that a person types over a formula. Thus a later evaluation cannot revert a write.

## AD-3: No default value in a cell template

`CellDef.default` is removed. The expression is the source of truth, thus it is also the default.

## AD-4: The contract of NodeOps

`splash` gives `true` when the value changed, `flow` gives the nodes that a change makes dirty, and `deref` is the one path resolver. **Changed in October 2026:** `splash` takes an `Optional`, because `none` is a value (AD-19).

## AD-5: The interpreter takes a resolver

`evaluate(expr, resolver, ops, issues?)` takes a function from a path to an `Optional`. There is one path semantic for all layers, and no context object to materialize.

## AD-6: Issues and not a result type

The interpreter collects `EvalIssue` records when the caller gives an array. The result type stays `Optional`. Thus each `none` has a cause, and the call sites do not change.

## AD-7: Class methods as NodeOps in biblo

`classNodeOps(b)` gives NodeOps that use the `splash`, `flow` and `deref` methods of the class of each node. The node layer knows nothing of biblo, thus the layers stay in their order.

## AD-8: Lazy special forms

The interpreter evaluates `if`, `and` and `or` lazily, before it looks for an op. `fn` makes a lambda, thus `map` works with pure expressions. October 2026 adds the `record` form.

## AD-9: The semantics of the seat package in node

The node layer has structural seats and `setSlot`, which is the rewalk of the seat package. The seat package stays as a library of path subscriptions over plain values. **Changed in October 2026:** `setSlot` makes the record of the container again (AD-20).

## AD-10: Prime polymorphism is deferred

String class names are not a bottleneck. The engine adds prime polymorphism only when a real need comes. **Changed in October 2026:** the need came with views for compositions. Class names stay strings, and traits use prime fingerprints (AD-30).

## AD-11: Draggable class names

July: a set of class names, which the app kept in sync with the registry, made a text draggable. **Changed in October 2026:** the set is removed. The keys of the class cards are `ClassName` instances. Thus a draggable name is a position in the type graph, not a text content (AD-25, R-27).

## AD-12: Dehydrate is a class method

Each standard class has a dehydrate method, and the extends chain resolves it like hydrate and render. The engine has no knowledge of a specific class.

## AD-13: Playwright for the viewer

July: plain driver scripts in `scripts/`. October 2026: a Playwright test suite in `packages/viewer/e2e` replaces them, and CI starts it.

## AD-14: Ordered epochs

An epoch evaluates its closure in topological order, thus a diamond with arms of different length cannot read an old value. Each node evaluates at most one time in each epoch.

## AD-15: Expansion lives in node

`expandNode` makes each field of an object value a slot node. **Changed in October 2026:** the expanded node becomes a container whose expression is the record of its slots. A write to it collapses the expansion (AD-20, R-09).

## AD-16: The template monorepo

**Question:** Which shape for the repository? **Decision:** The shape of the shared template: pnpm 12, TypeScript 7, Vitest 5, the configs of `@mark1russell7/cue`, and packages that other packages use as source. **Why:** One shape for all repositories of the owner, no build step between packages, and the same checks in CI.

## AD-17: The store owns its semantics

**Question:** Where do the NodeOps and the op registry live? **Decision:** In the store: `nodeStore({ nodeOps, ops })`. **Why:** Before, each call gave its own NodeOps. Thus two callers could evaluate one store with different semantics (R-14).

## AD-18: Writes flush unless batched

**Question:** Who makes a store consistent after a write? **Decision:** The write. It touches what it changes, and a flush rewires and evaluates at its end. `batch` defers the flush to the end of a transaction. **Why:** A host can forget `wireSeats` or `resolveAll`, and a full resolution after each action was slow.

## AD-19: None propagates

**Question:** What does a node hold when its expression has no result? **Decision:** `none`, and the change propagates like each other change. **Why:** Before, the node kept its old value, thus the value and the expression disagreed (R-07).

## AD-20: Containers are records of their slots

**Question:** What is the value of a node with slots? **Decision:** The record of its slot values, through a generated `record` expression. A write to a container collapses it. **Why:** One rule replaces the read-time materialization and the dirty rule of the ancestors, and a write cannot hide behind old slots (R-09, R-11).

## AD-21: Ownership and removal

**Question:** What does a removal remove? **Decision:** The node and the slot nodes that it owns (`parent`). The other holders lose their slots, and the readers evaluate again. **Why:** A removal left readers with old values and slots that pointed at nothing (R-08).

## AD-22: Instances follow their class

**Question:** Does an edit of a class reach its live instances? **Decision:** Yes. `updateClass` gives the new expression to each instance cell that still has the old one. A cell with an edit or a binding of its own keeps it. **Why:** Classes are templates, and the viewer edits classes and instances in the two directions.

## AD-23: The session model of the viewer

**Question:** Where does the state of the viewer live? **Decision:** In `ViewerSession`, outside React, which the view reads with `useSyncExternalStore`. **Why:** The old component read a mutable engine from a ref during the render, and its flows had no tests. The session has headless tests.

## AD-24: The data view is read-only

**Question:** What does an edit in the data view do? **Decision:** The data view does not edit. **Why:** The old data view edited a copy, and the next toggle lost the edit (R-30). A write back to the instance needs a rule for each class. **Changed in the second pass:** the rule exists (AD-36).

## AD-25: Invalid card edits are refused

**Question:** What happens when an edit of a class card gives an invalid class? **Decision:** The session refuses it, shows the card of the current class again, and shows a notice with the reason. A new class name is refused too. **Why:** An invalid render method stopped the full viewer (R-31), and a rename needs updates of subclasses and instances. **Changed in the second pass:** `renameClass` does these updates, thus a card renames a user class (AD-37).

## AD-26: The site

**Question:** How does render publish its documents? **Decision:** A site in `packages/site` with Astro and Starlight, on GitHub Pages. The site makes its review and decision pages from `docs/`. **Why:** One source for each document, and live demos of the engine next to the text.

## AD-27: Cycles iterate to a stable value

**Question:** How does an epoch evaluate a cycle? **Decision:** The epoch orders the strongly connected components (Tarjan). The members of a cycle evaluate again until they are stable, up to 100 rounds. **Why:** With Kahn's algorithm, a reader of a cycle could evaluate before the cycle (R-32). A spreadsheet also iterates a circular reference with a limit.

## AD-28: Ownership is explicit

**Question:** Which container owns a node? **Decision:** Only the container that a write names with `own`, or the container that made the node (an expansion, an instance). A shared node is not owned. A container that drops an owned node removes it. **Why:** Ownership by the first container that took a node left orphans after a slot change. Also, a removal could remove a node that the user made (R-46).

## AD-29: Bound cells stay bound

**Question:** How does `updateClass` know that a cell has a binding? **Decision:** The biblo records the bound cells of each instance. **Why:** A comparison of expressions cannot tell a binding from a default with the same value (R-47).

## AD-30: Traits with prime fingerprints

**Question:** How does a view apply to each class with a structure, for example each class with the cells `x` and `y`? **Decision:** A trait gives methods to each class with a set of cells. Each cell and each typed cell gets a unique prime. A trait applies when its fingerprint divides the fingerprint of the class, and only the most specific traits count. A method that two of them give is ambiguous: no trait gives it, and the viewer shows the ambiguity. The traits are between the root of the extends chain and the other classes of the chain.

**Why:** The extends chain gives one parent to a class, but a view belongs to a structure. With divisibility, the order of the cells does not matter, and an ambiguity is explicit and not silent.

## AD-31: The targets op

**Question:** How does a custom `deref` stay reactive? **Decision:** `NodeOps` gets a fourth op, `targets`: the nodes that a read goes through, and its terminal node. The engine seats each reader on them, and the order of an epoch uses them too. A class with its own `deref` gives its own `targets`. **Why:** The engine followed the default slots for the seats. A `deref` that read another node (an alias) missed each change of that node.

## AD-32: Summaries are class methods

**Question:** How does a view abstract an instance to its boundary? **Decision:** A class can have a `summary` method next to `render`. It is an expression with the same builder and the same render context. `Top` gives a generic summary: the class name and a brief text of the dehydrated value. A leaf gives its render as its summary, thus it does not collapse.

**Why:** A summary that is a method is data. The type graph shows it, a person edits it, the extends chain resolves it, and a trait can give it. A separate summary language is a second builder.

## AD-33: A view policy and levels

**Question:** Which instances show their summary? **Decision:** `splay` takes a view policy: `isExpanded(id, level)` and `setExpanded`. The level of an instance is the number of collapsible instances above it. `viewPolicy(levels, overrides)` expands each level below `levels`, and the choices of a person have precedence. The `frame` of the kit wraps each collapsible instance, for example with a disclosure control.

**Why:** A level that counts only collapsible instances is a level of detail, not a depth of the tree. A pair or a leaf does not use a level. Without a policy, `splay` renders each full view, thus the old callers see no change.

## AD-34: The formula language

**Question:** How does a person read and write an expression without its JSON form? **Decision:** `formatExpr` and `parseExpr` give a text form of the IR: JSON literals, dotted paths, calls, and infix ops with three levels of precedence. A name that is not plain goes in backticks. For each valid expression, the parse of its format gives it again. **Why:** The tree view is exact but long, and a one-line formula is the natural summary of an op application. The text form maps one to one to the IR, thus it is the same builder, not a new language.

## AD-35: Undo replays a record of actions

**Question:** How does the viewer undo an action? **Decision:** The session records each action that changes the model. Undo builds the model again and replays the record without the last action. The IDs are deterministic, thus a replay gives the same IDs, and the choices of the level of detail stay. The record is also the saved session (in the browser, and as a file).

**Why:** An inverse for each action needs knowledge of each layer. A replay needs only determinism, and it tests that determinism at each undo.

## AD-36: The data view writes back

**Question:** What does an edit in the data view do? **Decision:** It changes the item. A class with a `value` cell or a hydrate method gets the dehydrated data again (`rehydrate`). A class without them dehydrates to its cells, thus each field goes back to its cell. A user class also gets the new value as the default of its cell.

**Why:** The data view shows the dehydrated value, thus hydrate is its inverse. `rehydrate` keeps the ID and the class of the item, and it keeps the children that do not come from the value. An edit goes directly to its twin: the instance of the item at the same place, with the same value. This applies to a value, an add, a removal, a move and a replacement. Thus the classes of the item stay.

## AD-37: A card renames a user class

**Question:** What does a new name in a class card do? **Decision:** For a user class, `renameClass` renames the class, its subclasses, its typed cells and its live instances. A standard class keeps its name, because the kits dispatch to it. A name in use is refused. **Why:** The rename was the last edit of a card that the viewer refused.

## AD-38: A drag does not move the layout

**Question:** Where does a person drop a class? **Decision:** On a container. An empty container shows a drop zone, because it has no other area. A container with children is itself the target: a drag marks it with an outline, and its add menu is in its corner. The add menu is the path of the keyboard.

**Why:** A drop zone in each container made the views long. A zone that appears at the start of a drag moves the layout under the pointer.

## AD-39: The children of a container

**Question:** How does a person remove a child or change its place? **Decision:** Each child of an editable container has controls: move it earlier, move it later, and remove it. The last child also has the add menu of its container. The controls are an overlay at the corner of the child, and they show on a hover or a focus. The session records `delete` and `move` like each other action.

**Why:** The viewer could add a child, but it could not take one back. An overlay takes no width from the layout, thus a card at the full level stays inside its panel.

## AD-40: Checkpoints for undo

**Question:** How does undo stay fast in a long session? **Decision:** The node layer gives `forkStore`, and the class layer gives `forkBiblo`: independent copies with the same counters. After each 25 recorded actions, the session keeps a copy of its model. Undo copies the nearest checkpoint and replays only the actions after it. Undo removes the checkpoints after the new end of the record.

**Why:** A full replay took 0.3 seconds after 300 actions. The expressions, the values and the classes are immutable, thus a copy shares them, and a copy of the model costs a few milliseconds. A test compares each undo from a checkpoint with a replay from the start.

## AD-41: A saved session names each instance by its place

**Question:** How does a saved session apply to a later version of the viewer? **Decision:** Each recorded action keeps the place of its instance from before the action. A place is a root, the positions of the children from the root, and the class of the instance. A root is the entry of a class in the type graph, a canvas item, its data view, the search box or the type graph.

A restore finds the instance of each place, and it refuses a place whose instance has another class. The first action that does not apply stops the replay, and the actions before it stay. A saved session of version 1 has no places, thus it applies only to the same initial model.

**Why:** An ID depends on the number of instances before it. A new atom or a new standard class changes each later ID. Thus a record of IDs applied to the wrong instances, or the viewer refused it. Without the places, the autosave of each person was lost at a change of the model. An autosave that does not load in full stays under another key, and the page offers a download.

## AD-42: The viewer on each browser and on a touch screen

**Question:** How does the viewer work without a drag, and in each browser? **Decision:** The canvas has an add menu of the classes. A tap gives the focus to a child of a container, thus its controls show. A coarse pointer gets controls of at least 28 pixels, and they go below their child. The page keeps the class of its own drag, and a drop reads it before the drag data. The browser tests run in Chromium, Firefox and WebKit, and on a phone with WebKit and a phone with Chromium.

**Why:** A touch screen has no hover, and most touch browsers start no drag. WebKit keeps only the standard types of the drag data, thus a drop in WebKit found no class.

## AD-43: An import is one step of the record

**Question:** How does an import keep the session from before it? **Decision:** An import adds a reset and the actions of the file to the record. Each action of the file is joined to the step before it. Undo and redo take a full step, thus one undo takes back the full import. The saved session keeps the steps (`joined`). An autosave at the start of the viewer replaces the record, because the record is empty.

**Why:** Before, an import replaced the record. A wrong file thus deleted the work of the person, and the next autosave deleted it from the browser too. A reset was already an action of the record, thus undo brought the old state back. An import works the same way.

## AD-44: The public API of the first release

**Question:** Which parts of the API change before the first release on npm, because a later change breaks the users? **Decision:** The packages publish as `@mark1russell7/render-<name>`, because another npm user has the scope `@render`. The `value` of a public `Node` is read only, and a `splash` op writes it through a `SplashTarget`. An op of `Ops` can declare the types of its parameters. The `App` of the viewer saves to the browser only with a `storageKey`. A hydration that fails throws.

**Why:** An independent review of the API before the release found these points. A writable `value` let a caller skip the propagation. A default storage key made two viewers on one page write over each other. A partial tree without an error hid the failure. The versions start at `0.1.0`, thus a later change of the API is a new minor version.

## AD-45: Expressions as coeval documents

**Question:** Which form does an expression have outside of render, for example in a store, in a file or in another language? **Decision:** The interchange form is a document of [coeval](https://github.com/mark1russell7/coeval), with the rules of its decision D12. `toDocument` writes the document of an expression, and `fromDocument` reads it. The interpreter keeps the tagged IR, and the formula language stays the text form of the IR.

**Superseded in October 2026:** AD-46 removes the tagged IR. The document is the expression, and the kernel of coeval evaluates it.

- A reference starts at `names` when an enclosing `fn` binds its first segment. Else it starts at `world`. A host finds `self` and `parent` by name, thus they are `world` paths.
- `record` and `fn` are the shared constructs. `if`, `and`, `or` and the ops of the registry, `call` included, are op applications, because D12 does not name them as constructs.
- A form that a construct cannot keep exactly stays an op application. Thus each tree of the IR has a document, and the round trip is exact.
- The root of a document is always an envelope. Thus a boundary that takes both forms can tell them apart. A literal at the root is a `lit` envelope.
- `undefined` and the numbers that JSON cannot write are the extensions `["ext", "undefined"]` and `["ext", "number"]`.
- A term with a `name` or `own` entries is not valid. A `world` path whose first step is a parameter is not valid, because render reads the parameter first.
- Each entry point that takes an expression from data also takes a document. These are `evaluate`, `addNode`, `setExpr`, the class registry and the card of a class in the viewer. A tree of the IR stays the same object.

**Why:** One document model lets a tool read, check, show and change the terms of each language with one set of code. A document that is not valid fails as a malformed tree fails: `none` with a `bad-expr` issue. Thus the interpreter stays total.

## AD-46: Expressions evaluate through the coeval kernel

**Question:** Where are the evaluator, the scope analysis and the checks of an expression? **Decision:** A coeval document is the one form of an expression in each package. The kernel of coeval evaluates it, finds its references and checks it, by its decision D13. On 2026-10-21, the owner asked for this change. The shared machinery is in coeval one time, with one set of tests. The project render keeps only its own parts: the formula language, the ops, the store of nodes and the epochs.

This decision supersedes the clause of AD-45 that keeps the tagged IR.

- The machine of render is the formula kit of the kernel with the profile of render. The truth of a value is the truth of JavaScript, and `and` and `or` give the value that decided.
- An `if` without `else` gives `undefined`. A `record` leaves out a field that fails. The nesting has a limit of 1000 documents.
- `if`, `and` and `or` are the constructs of D13. The documents of version 0.1.1 (`["ops", "if"]`, `["ops", "and"]` and `["ops", "or"]`) still evaluate.
- The kernel compiles an expression one time. A node compiles its expression at a write, and each epoch evaluates the plan.
- The store is the host thing of the root `world`, and it gives each path to its `deref` op in one call. The navigation is plain, thus a value with the shape of a reference stays a value.
- `refsOf` gives the reads of a node, `mapRefs` scopes the cells of an instance, `docEquals` compares two expressions, and `check` validates one.
- The view of a construct, for example `if` or `fn`, reads its parts with `partsOf` of the kernel. The evaluator and the checks read each document with the same function. Thus they see the same parts.
- The tagged IR, the interpreter, `deps`, `forEachFreeRef`, `mapFreeRefs`, `exprEquals`, `toDocument` and `fromDocument` are removed.
- A failure in the body of a `fn` fails the op that calls the function. Before, the function gave `undefined`.
- A value is a literal argument of a document. Thus a drop of a value class into the arguments of a method makes a valid method.
- The formula language cannot write some constructs of the kernel, for example `let`. `formatExpr` writes `…` for such a part.

**Why:** AD-45 shared only the documents. Each language kept its own evaluator, scope walker and checks, thus the same rules had several copies and several sets of tests. With one kernel, one correction corrects each language. Three releases of the kernel came from this work:

- `0.2.2`: a host thing answers a path of keys on the quick path of a resolution.
- `0.3.0`: a profile can give `undefined` as the value of an `if` without `else`.
- `0.3.2`: a compilation without a trace is approximately two times faster.

The packages of render depend on `^0.6.3`. A host with other languages on the same version has one copy of the kernel. These releases of the kernel changed render:

- `0.4.2`: an endless recursion gives `#DEPTH!`, not `#CALC!`. Thus its issue is `bad-expr`, not `op-threw`.
- `0.4.3`: `docEquals` compares a host value, for example a date, by identity. Thus a cell of an instance with an edit keeps the edit.
- `0.4.3`: `machineOf` gives the hook `known` of the kernel. Thus `check` with the machine of a registry gives `#NAME?` for an unknown op.
- `0.4.3`: the parameters of a `fn` are a list of different texts. A `fn` with other parameters is not a valid expression.

The releases `0.5.0` to `0.6.3` of the kernel did not change render. Render has no host `perform` and does not use the standard tree of the kernel. Thus the two corrections of `0.6.3` do not change a result of render.

## AD-47: The page document

**Question:** Which form does a page of blocks have in a store, and what can its actions do? **Decision:** A page is a stored coeval envelope of the type `page`, in the format `page/1`, in the package `@mark1russell7/render-page`. The store keys (`format`, `id`, `version`, `updated`, `workspace` and `edition`) are beside the envelope keys. A typed change sets only a part of the value. An action starts only a read procedure, or it writes a state field of the page.

- A block names a component record of the catalog of splay by its id. The package has no registry of components.
- `page/1` evaluates nothing. Thus the envelope has no `name` and no `own` entries. The props, the rows and the initial values hold no envelope, except a `lit` document.
- A `lit` document is the escape for plain data with the form of an envelope, for example a row `{ "type": "cpu", "value": 3 }`. Its value stays as it is. The draw plan, the page state and the write check use the plain data.
- The cost: a writer must put each such record, or the full list of rows, in a `lit` document. Without it, the check refuses the data and its words name the escape.
- The check does not read the schema of a prop to find an envelope. The form check has no catalog, so one page must have one meaning on each host.
- An argument of a call holds JSON, `lit` documents and `ref` documents. A reference reads the root `event` or the path `names`, `state`, field. The other roots of coeval are refused. A call has no nested call.
- The host gives the facts of each procedure: its effect and the flag for page actions. Only a procedure with the effect `read` and the flag passes. An unknown procedure is refused. `runAction` applies the rule again at run time.
- A page has no confirm words, because no action of `page/1` writes outside the page.
- A failed call is a mark on the block that started it, not a block of its own.
- The versions and the proposals of a page are in the entry `/versions` of coeval. The package gives only `pageAlgebra`, the change algebra of a page.
- A newer format comes through `FormatMigration`: the package that reads `page/2` adds the step from `page/1`.

**Why:** A page is data that a person or an agent writes, and other persons open it. Thus a page must not start a write as its reader. The rule fails closed, so a new procedure is refused until its host flags it. The store keys are outside the value, so no change of a page can move it to another workspace. One version model for each document type is in coeval, so the rules of a conflict and of a proposal have one set of tests.

## AD-48: The loader of a draw plan

**Question:** How does a page load the modules of its blocks? **Decision:** A draw plan names the module, its version, the props and the slot. The entry `/runtime` of `@mark1russell7/render-page` has a loader and the preload links. A page has one loader, and the loader imports each module and version one time.

- The root entry stays free of I/O. Only `/runtime` imports modules and sends telemetry.
- The loader and the preload links use one address function. Thus a preload link always has the address of its import.
- The version goes into the address. A host that serves only one version gives its own address function, and it refuses each other version.
- A plan can come from a server as JSON, and an import runs code. Thus the loader checks again that the path is under `/shared/`.
- A problem is a value with a kind and an error record. The promise of a load does not reject for an import that fails.
- Only the span of a failed import is marked as failed. A module with no correct export does not mark the span of the page.

**Why:** Two blocks of one component must not load its module two times. A bad version must not stop the other blocks of a page. The version `1.0.0` of the package waits until an app uses the runtime.

## AD-49: The mount contract of a component

**Question:** How does a component mount in a page, load its style and get the theme? **Decision:** A module exports one synchronous function, `Mount`. It gets a shadow root and the facts, and it gives `update` and `unmount`. The runtime makes the root, and one mounter serves a page.

- The runtime owns the host element. Thus an unmount removes each node of the block, also when the `unmount` of the module throws.
- A theme is the scheme and a fixed list of tokens. A site with other names maps them in `readTheme`.
- All the roots of a page share one style sheet for the theme. A theme change is one write of that sheet and one update of each block.
- The style of a module goes in with `addStyle`, as a constructed style sheet. A link element loads later, so its block has a frame with no style.
- An update has all the facts, not a difference. Thus a component has one draw path for props, data and theme.
- A problem has a kind and an error record, as in AD-48. AD-50 adds the fallback of a block that fails.
- The mount has no procedure. Its input is a DOM node and its output is a handle with functions, and JSON holds none of them.

**Why:** A new mount at a theme change loses the state of a component, for example the text in a box. A shadow root keeps the style of the page and of each component apart.

## AD-50: The fallback of a block that fails

**Question:** What does a reader see when the component of a block fails? **Decision:** The block shows a fallback in its root: words that name the missing part with the reason, and the table view of the data. The error goes to `onProblem` as one error record, and nothing goes on the console.

- A failure is a module that does not load, a mount that throws or an update that throws. The other blocks of the page continue.
- The table view is a component of the catalog, and the host gives it in the option `table`. It mounts by the contract of AD-49, with the loader, the theme and the telemetry of each other component. Thus the runtime has no table of its own.
- A component whose update threw can be in a bad state. The runtime stops it and removes its nodes, and the next plan mounts it again.
- A theme change does not mount a failed component again. It updates only the table view.
- The loader keeps a module that did not load (AD-48). Thus a new plan of that block gives only new data to the table view.
- A table view that fails gives a second fallback with words only, and a second problem. No fallback has an empty space.
- The reason comes from the error record, after its redaction of secrets.
- The span of the mount of the table view is a child of the span that failed, with the attribute `page.block.fallback`.

**Why:** A block that goes from a page gives its reader no sign that data is absent. The data of the block is there when only its component fails, so the reader gets the data. This decision replaces the rule of the first version of AD-49, which removed the block.

## AD-51: The state of a page and the run of its actions

**Question:** Where does a page keep its state, and how does an action run? **Decision:** The function `pageState` of the entry `/runtime` keeps the state in the node store of `@mark1russell7/render-node`. An action runs through `runAction`, and a call goes to the caller of the host.

- Each state field is a node. Each binding has a node: a record of the fields that its read uses. A binding with steps uses each field, because a step program can read the full state. A step gets `null` for a declared field with no value, so it can tell "no value" from an unknown name.
- The epoch of a write gives the binding nodes that changed. The runtime reads only these bindings again. A field that keeps its value starts no read.
- The result of each binding and the call mark of each block are nodes too. `facts()` gives the facts of the draw plan from the store.
- A set writes a field. A call runs a read procedure and writes the output to the field `into`. An output that does not fit the schema of the field is a problem, and the field keeps its value.
- The runtime serves the source kinds `procedure` and `state`. The kind `procedure` applies the read rule of AD-47 before each read. An adapter of the host does not replace it.
- A newer call of an action or of a binding aborts the signal of the older call, and the runtime drops the older answer.
- The context pool of AD-47 holds the label, the icon and the flags of an action. The command stays in the page action, because the pool holds no function.

**Why:** A page is data that a builder edits. A second reactive map keeps a second copy of the state of the node store. A read rule only at the write check lets a page from another store start a write, so the runtime applies it again. Without the drop of an older answer, a slow answer of an old filter replaces the list of the new filter.

## AD-52: The mount of a page

**Question:** How does a host draw a page document? **Decision:** The entry `/runtime` has one function, `mountPage`. It takes the value of a page, the catalog, the procedures and the caller of the host. It joins the page state, the draw plans, the loader, the mounter, the layout and the live region.

- A page that does not pass its check, a theme with a missing token or an unknown table view gives an error. Then the container stays empty, so a host does not show half a page.
- A view that the catalog lacks is a problem of one block, because a reader can have an older catalog. The block shows the reason and its data.
- A change of the state gives the names of the fields, the bindings and the calls that changed. The runtime plans only the blocks that name one of them, or whose condition does. A property test compares the page after random changes with a page drawn from scratch.
- A hidden block has no component. A component that nobody sees must not read or draw.
- The reason of a failed read comes from the error record, after its redaction of secrets. The raw words of an error do not go on the page.
- A source that can push its changes stays open (`bindLive` of splay). `pageState` keeps one read as its default, so its hosts see no change.
- The runtime follows the theme with `followTheme`. A host that has its own theme gives the option `theme` and starts `setTheme`.
- The token file of the host is the one place that decides between light and dark. The runtime reads the scheme from the page: `color-scheme`, or the tokens `--bg` and `--ink`. It does not read the color setting of the system.
- The load gate compares pairs of loads: a page document against a hand-written page with the same components and data. The network is slow, because the cost of a document is the code of its runtime.
- The first version of the runtime did not pass that gate. AD-53 has the cause and the correction.
- `mountPage` has no procedure. Its input is a DOM node and functions, and JSON holds none of them.

**Why:** Each host wrote the same join of the parts by hand: the plans, the marks, the theme and the problems. A second host with a different join gives a different page for the same document.

## AD-53: The fast start of a page

**Question:** A page document loaded 1.43 times slower than its page of code. Where did the time go, and what makes the load fast? **Decision:** The state of a page uses a store with no evaluator, and the first reads of a page do not wait for its runtime.

The document loaded approximately 61 kB more of compressed code than the page of code. That code had three costs:

- **The evaluator.** The node store imported the kernel of coeval, approximately 29 kB. `page/1` evaluates no formula. The entry `/plain` of `render-node` has the same store for `lit`, `ref` and `record` documents. The engine takes its language as a parameter, so there is one engine. A property test compares the values, the reads and the epochs of the two languages. Another document throws, thus a formula cannot give a wrong value in silence.
- **The chain of requests.** The reads of the data started only after the full runtime was there. The page is data, so its first reads are known before that. `startPage` of the entry `/start` starts them and loads the runtime at the same time.
- **A second check.** `mountPage` checked the page, and then `pageState` checked it again. The load has one check after this change.

The result in CI on 2026-12-21, with 40 pairs of loads in each run and the limit 1.2. Each time and each ratio is the 75th percentile:

| Version | Page document | Page of code | Ratio | 95 % interval |
| --- | --- | --- | --- | --- |
| Before | 219.8 ms | 155.2 ms | 1.427 | 1.421 to 1.436 |
| After | 161.9 ms | 152.3 ms | 1.069 | 1.063 to 1.076 |

A host that calls `mountPage` in its first script gets only the smaller runtime. The gate measures the fast start, not that host.

The rules of the early reads:

- An early read is a guess. The runtime makes each call as before, and it takes an answer only for the same procedure and the same input. Thus a wrong guess costs one read, and it does not give wrong data.
- The read rule of AD-47 applies before each early read. Only a read procedure with the page flag starts.
- The check of the page stays before the draw. A bad page still leaves the container empty, and its early reads get the abort.
- A value of the address is input from outside. Only the runtime can check it, so a binding that reads such a value waits.

Three gates hold the result. A unit test holds the size of the files before the first read, and it refuses an evaluator in the runtime. A browser test keeps the runtime back until the reads are out. The load gate of AD-52 holds the ratio, with the same limit of 1.2.

Each fixture page of the load gate has a build of its own. One build of the two pages splits their shared code into more files, and that makes the page of code slower.

**Why:** A smaller runtime alone is not sufficient, by an estimate from its bytes. No run measured it. A page of code starts its reads after 8 kB of code. A page document can do almost the same, because its reads are data.

## AD-54: A component of a catalog in a page

**Question:** The catalog of splay and this runtime have two contracts of a component. How does one chart draw in both? **Decision:** The contract of the catalog is the one contract of a shared component. The runtime has one adapter, `mountPlan`, that turns such a component into the mount of a block.

- The host tells which modules need the adapter, with the option `adapt`. The two contracts are functions with the same count of parameters, so the runtime cannot see the difference.
- The component draws into an element of its own in the shadow root. Its style sheet comes as the text `css`, because a style of the page does not go into that root.
- The contract gives the color scheme at the mount only. Thus a new scheme destroys the component and mounts it again with the last facts. New tokens of the same scheme need no call.
- An event of a destroyed component does nothing.
- The types of the contract are in this package until the release of splay that exports the type `Mount`. The tests use two charts with the form of a chart package, because no such package is a dependency.
- `mountPlan` has no procedure, for the reason of AD-52: its input and its result are functions.

**Why:** A chart with code for each host needs a new release for each new host. An adapter in each site gives a different result for the same chart.

## AD-55: The load tests run one at a time

**Question:** The time of the page of ten blocks came near its budget of 50 ms, and two runs did not decide. What made the load slower? **Decision:** The project `load` of the browser tests has one worker.

This file got a second load test for the ratio of AD-52. CI has two workers, so the two tests operated at the same time and shared the processors. Before the second test, five results had a 75th percentile between 22.7 and 32.6 ms.

The table has the results of CI on 2026-12-21, with 40 loads in each result:

| The two load tests | 75th percentile | Result with the budget of 50 ms |
| --- | --- | --- |
| At the same time | 52.3 ms | Not decided |
| One at a time, first result | 38.7 ms | Within |
| One at a time, second result | 22.9 ms | Within |

- The budget and the count of loads stay the same.
- A unit test holds the setting of one worker.
- The log line `page-load-work` gives the parts of a load: the scripts, the styles, the layout and the modules.
- The runtime writes the style sheets of a new root one time, and not two times. A unit test counts the writes.

**Why:** A budget in milliseconds measures the page only when no other test uses the processors.

## AD-56: The telemetry of one block of a page

**Question:** A page has many components, and their records are in one stream. How does a person see the records of one component? **Decision:** Each block has an id, and the runtime puts it on each span and each log record of that block. The entry `/inspect` keeps the last records by id and shows them from the action ring of the block.

- The id is the id of the page and the key of the block. It is the context key `page.node.id`. The runtime gives the context as a value, so the id is there also with no context manager.
- A component gets a tracer, a meter and a logger that are bound to its node. Thus a component needs no code for this.
- The id is not on a metric. A page with many blocks makes a new series for each one. The store counts the measurements of each node by the context of the call.
- The store is in the page and holds a fixed count of nodes and records. It sends nothing.
- The panel is the context inspector of `@mark1russell7/otel-ts`, with a table for the metrics. It shows the names of the state fields, and not their values, because a field can hold private words.
- The entry is separate from `/runtime`, so a page with no inspector loads none of its code.
- The entry has no procedure, for the reason of AD-52: its input is a mounted page.

A span of a shared module goes to the first block that uses it. The import then needs a context manager, because the loader reads the active context.

**Why:** A filter by the name of a view gives the records of each block with that view. Only an id of the block gives the records of one.

## AD-57: The formula language is a profile of the syntax kit

**Question:** The formula language of AD-34 had its own parser and its own printer. coeval has one parser and one printer that read a profile. Which one does render use? **Decision:** `FORMULA_SYNTAX` is the profile of the language, and `parseExpr` and `formatExpr` call `parse` and `print` of coeval.

- render keeps the two steps that need its documents. A reference to a parameter of a `fn` gets the root `names`. A part without a text becomes `…`.
- A failure has the new field `issues` with each fault of the text. `message` and `offset` are the first fault. The messages are the messages of the kit.
- The texts of the documents stay, with four differences. A list has a space after each comma. A key of digits with a zero at its start goes in backticks. A form with the wrong arguments, for example `if(x)`, is a fault of the text. An item of a list is a value that JSON writes, thus `[NaN]` is a fault too.
- The text has a limit of 512 levels, and not 1000. The parser of the kit uses more of the stack for each level. The kernel still evaluates 1000 levels.

The old and the new code gave equal documents for 20000 generated expressions.

**Why:** Two parsers of one kind of text need two sets of tests. An editor that reads a profile can read this language too.

## AD-58: One signal interface for two libraries

**Question:** Code with no framework needs signals, and its host has a reactive graph: the one of Angular or the one of preact. A second graph in one page gives values that are not in step. Where is the interface that hides the library? **Decision:** `render-node` has the entries `/signals/angular` and `/signals/preact` with the same names. The build of the host selects one entry.

- The two libraries are optional peer dependencies. The root entry and `/plain` import neither.
- One contract test runs on both entries, with a table of the differences that stay. A property test compares the values after random writes.
- The node store does not use the signals. It has ordered epochs, and a signal has one value with its readers.
- The entries have no procedure and no telemetry. A signal lives in one process, its values can be functions, and a page reads it thousands of times in one second.

**Why:** An interface with one home has one set of tests. A new library is a new entry, and the code that uses the interface does not change.

## AD-59: The optional type comes from its home package

**Question:** `render-optional` and `@mark1russell7/optional` had the same three types and the same eleven functions. Which package do the other packages import? **Decision:** They import `@mark1russell7/optional`. `render-optional` only gives the same types and functions again, for existing users.

- Do not import `render-optional` in a package of this repository.
- A test compares each function of the two packages by identity. A second copy makes it fail.

**Why:** Two copies give two `none` objects in one program. A correction of the home package did not get to the users of render.
