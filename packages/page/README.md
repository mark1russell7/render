# @mark1russell7/render-page

[![npm](https://img.shields.io/npm/v/@mark1russell7/render-page?color=2346c4)](https://www.npmjs.com/package/@mark1russell7/render-page) [![CI](https://github.com/mark1russell7/render/actions/workflows/ci.yml/badge.svg)](https://github.com/mark1russell7/render/actions/workflows/ci.yml) [![license: MIT](https://img.shields.io/badge/license-MIT-2346c4)](https://github.com/mark1russell7/render/blob/main/LICENSE)

A page document of the format `page/1`. A page has blocks, a layout, bindings, actions and state fields. Each block names a component of the catalog of [`@mark1russell7/splay`](https://www.npmjs.com/package/@mark1russell7/splay) by its id. Each action is a leaf action of the context pool, with the event of a block that starts it and one command.

The package has these parts: the form of a page and its check, the typed changes and their change algebra, and the rule of actions. It also has the format path and the draw plan. The root entry does no I/O. The entry `/runtime` mounts a page in the browser with one function, `mountPage`. The entry `/start` does the same and loads faster. A host keeps the store and the procedures.

```sh
npm i @mark1russell7/render-page
```

## The form

A page is a stored [coeval](https://www.npmjs.com/package/@mark1russell7/coeval) envelope. The envelope keys are `type` (always `page`) and `value`. The store keys are beside them.

```json
{
  "format": "page/1",
  "id": "service-metrics",
  "version": 3,
  "updated": "2026-12-12T00:00:00Z",
  "workspace": "team-a",
  "type": "page",
  "value": {
    "title": "Service metrics",
    "layout": { "column": [{ "row": [{ "block": "picker" }, { "block": "latency" }] }] },
    "blocks": {
      "picker": { "view": "table.rows", "rows": { "rows": [{ "id": "api" }, { "id": "web" }] } },
      "latency": { "view": "chart.time-series", "bind": "latency", "showIf": { "state": "service" } }
    },
    "bindings": {
      "latency": {
        "source": { "kind": "procedure", "name": "metrics.read", "args": { "service": { "$state": "service" } } },
        "shape": "time-series",
        "map": { "points": { "fields": { "time": "t", "value": "v" } } },
        "steps": [{ "program": { "take": 100 }, "limit": 100, "budgetMs": 50 }]
      }
    },
    "actions": [
      {
        "id": "pick",
        "label": "Pick the service",
        "on": { "block": "picker", "event": "pick" },
        "command": { "set": "service", "value": { "type": "ref", "value": ["event", "id"] } }
      }
    ],
    "state": { "service": { "schema": { "type": ["string", "null"] }, "initial": null, "keep": "link" } }
  }
}
```

The parts of the value:

- **Layout.** A tree of `row`, `column`, `tabs` and `block` nodes, of depth 8 or less. Each block has exactly one place. A row becomes a column on a narrow screen.
- **Blocks.** A block has the id of a component record (`view`), an optional `major`, `props`, and the key of a binding or inline `rows`. Props and rows are plain JSON, because `page/1` evaluates nothing.
- **Plain data with the form of an envelope.** A record with only the keys `type` and `value` has that form, for example `{ "type": "cpu", "value": 3 }`. Write it in a literal document: `{ "type": "lit", "value": { "type": "cpu", "value": 3 } }`. One literal document can hold all the rows. This rule is for props, rows and initial values. The draw plan and the page state have the plain data, and `plainData` gives it to other readers.
- **Bindings.** The binding documents of `@mark1russell7/splay/bind`. Each step needs its time budget (`budgetMs`). Each `{ $state }` names a state field of the page.
- **Actions.** An action starts a read procedure (`{ call, into }`) or writes a state field (`{ set, value }`). The call is a coeval envelope: its type is the path of the procedure, and its value is the input.
- **State fields.** Each field has a JSON Schema, an optional initial value, and `keep`: `view` (the default) or `link` (the address of the page keeps the value).
- **Conditions.** `showIf` names a state field (the block shows when the value is not null) or a binding (the block shows when the binding gave one row or more). A condition has no expression.

The limits are in `PAGE_LIMITS`: 60 blocks, 40 bindings and 60 actions. The layout depth is 8 or less, the JSON depth is 32 or less, and the title has 200 characters or less.

## The check

```ts
import { checkWrite, readPage, runAction } from "@mark1russell7/render-page";

readPage(data); // the form check: any reader runs it, with no facts of a host
checkWrite(data, { catalog, procedures }); // the write check: the form check, then the facts of the host
```

Each problem has the JSON Pointer of the bad field and words, as the problems of the catalog. A read does not refuse a view that the catalog of the host lacks: the draw plan marks the block. A write refuses it.

## The rule of actions

An action of `page/1` starts only a read procedure, or it writes a state field of the page. The rule fails closed.

- The host gives the facts of each procedure: its effect and the flag for page actions. Only a procedure with the effect `read` and the flag passes. An unknown procedure is refused.
- An argument holds only JSON, literal documents (`{ "type": "lit", "value": ... }`) and reference documents. A reference reads the payload of the event (`ref("event", ...)`) or a state field (`ref("names", "state", field, ...)`). The other roots of coeval are refused.
- A page has no confirm words, no caller key and no children. The type of a call is a path: an event cannot name the procedure.
- `runAction` applies the rule again at run time. A page from a store that skipped the write check still starts no write. A reference to an absent value stops the action: a command does not start with a guess.

A failed call puts the mark `failed` on the block that started it. A block whose binding failed gets the part `missing`.

## The typed changes

```ts
import { applyChanges, diffValues, nextStored, pageAlgebra } from "@mark1russell7/render-page";

const changes = diffValues(before.value, after.value); // applyChanges(before.value, changes) gives after.value
const next = nextStored(page, [{ op: "title.set", title: "Our metrics" }], new Date().toISOString());
```

A change sets only a part of the value of the envelope. There are 13 kinds, from `title.set` to `state.remove`. No kind of change has a field for a store key. Thus no typed change can set the workspace, the id, the version or the edition of a page. The check of the page examines the result of the whole list.

## Versions and proposals

`pageAlgebra` is the change algebra of a page for the entry `/versions` of coeval. That entry keeps the versions and the proposals. This package keeps only the algebra.

- Version n is the replay of the changes of versions 1 to n (`replayAt`). The changes of version 1 come from the empty value (`firstChanges`).
- A snapshot at version k and the changes after it give the same page as the replay. The tests hold this law.
- A write that read an old version gets `CONFLICT` (`conflictOf`). A proposal keeps or drops each change (`decide`).

## The format path

`upgradeFormat` moves a stored page from an older format to `page/1`. It reads only the store key `format`, and it keeps the other store keys. `upgradeChanges` moves the changes of each version document with the same chain. The package that reads `page/2` adds its `FormatMigration` from `page/1`. A reader refuses a newer format with one problem.

A host can ship a page as a file of version 1 with an `edition`. `upgradeShipped` applies a new edition when nobody changed the page. When a person changed it, the new edition becomes a proposal, so no edit is lost.

## The draw plan

```ts
import { planPage } from "@mark1russell7/render-page";

planPage(page.value, { catalog, state, bound, calls });
```

The plan gives one item for each block, in the order of the layout:

- `draw`: the module, its version and the props of the component, the data, and the marks `reading`, `cut` (the rows shown of the total) and `call` (busy or failed).
- `missing`: a view that the catalog lacks, with the table of the data as the fallback, or a binding that failed.
- `hidden`: the condition of the block hides it.

Each item has its `slot`: the place of the block in the layout, as a list of indexes from the root. The `version` is the SemVer of the component record. For a module that the catalog keeps for an older major, it is that major.

## The page

```ts
import { errorView } from "@mark1russell7/otel-ts/error-view";
import { mountPage } from "@mark1russell7/render-page/runtime";

const made = mountPage(main, page.value, {
  catalog, // the catalog of components of the host
  procedures, // the facts of each procedure: its effect and the flag for page actions
  call, // the caller of the host: ({ procedure, input, signal }) => output
  table: "table.rows", // the component that shows the data of a block that fails
  onProblem: (problem) => problems.append(errorView(problem.record)),
});
if (made.tag === "err") problems.append(errorView(made.error.record));
else await made.value.ready; // true when each block shows its component
```

`mountPage` draws a page at the end of a container and keeps it current. It joins the parts of the next sections, and a host can also use each part alone.

- **Checks first.** A bad page, a missing theme token or an unknown `table` gives an error with its record. The container stays empty.
- **Changes.** A change of the state plans and draws only the blocks that depend on it. A hidden block has no component.
- **Live data.** An adapter of the host with `subscribe` gives new data to its blocks, with no new read.
- **Theme.** With no option `theme`, the page follows the theme of the document (`followTheme`). The document decides the color scheme: with `color-scheme`, or with its tokens.
- **Problems.** `onProblem` gets each problem of the page, of a block, of an action and of a binding. The runtime writes nothing on the console.
- **Title and marks.** Each block has its title, and words for a cut list, a read in progress and a failed call. A failure after the first draw goes to the live region.
- **Address.** `link` gives the state fields with `keep: "link"` at the start, and `onLink` gives them after each change.
- **End.** `unmount` stops each read, call and component, and it removes the page.
- **Telemetry.** The mount has the span `page.mount`, and the metrics `page.mount.duration` and `page.mount.problems`.

## The fast start

```ts
import { startPage } from "@mark1russell7/render-page/start";

const made = await startPage(main, page.value, { catalog, procedures, call, table: "table.rows" });
if (made.tag === "ok") await made.value.ready; // the same result as mountPage
```

`startPage` takes the options of `mountPage` and gives the same page. It is small, and it loads the runtime as a file of its own.

- **Early reads.** The page names its reads, so `startPage` starts them at once. The runtime loads at the same time and takes the answers.
- **The same rules.** The read rule applies to each early read. The runtime still checks the page before it draws.
- **Reads that wait.** A binding that reads a value of the address waits for the runtime, and so does an input with a list or an object.
- **A wrong guess.** The runtime takes an answer only for the same procedure and the same input. Each other early read gets the abort.
- **Preload.** Put a `modulepreload` link of the runtime file in the head of the page, next to the links of `preloadLinks`. With no link, the browser finds that file late.
- **Problems.** A runtime that does not load gives a problem of the kind `runtime`, and the container stays empty.
- **Telemetry.** The span `page.start` holds the early reads (`page.start.read`) and the mount. The metric `page.start.reads` counts the early reads by their end. The metric `page.start.runtime.duration` has the load of the runtime.

## The loader

```ts
import { addPreloadLinks, moduleLoader, preloadLinks } from "@mark1russell7/render-page/runtime";

const host = { base: "" }; // the options of the module addresses
addPreloadLinks(document, preloadLinks(plans, host));
const loader = moduleLoader(host); // one loader for one page
const got = await loader.load(plan); // ok: { url, mount }, err: a LoadProblem
```

The loader imports each module and version one time, also when many blocks use it at the same time. `preloadLinks` gives one `modulepreload` link for each of these imports. A server can put the same links in the head of the page.

- **Address.** The default address is `<base><href>?v=<version>`. The loader refuses a path outside `/shared/`, because an import runs code.
- **A version that does not exist.** The host answers its address with an error, and the loader gives a problem. A static host can ignore the query. Such a host gives `address(module, version)`, and that function gives `undefined` for a version that the host does not serve.
- **Problems.** `load` gives a problem as a value: `address`, `version`, `import` or `export`. Each problem has its words and an error record of [`@mark1russell7/otel-ts`](https://www.npmjs.com/package/@mark1russell7/otel-ts). The loader keeps a problem, so a new try needs a new loader.
- **Telemetry.** Each import has the span `page.module.load` and the metric `page.module.load.duration`. Each problem adds to `page.module.problems` and gives one log record with the trace link. With no SDK in the page, these signals go nowhere. The loader writes nothing on the console.
- **Gates.** CI holds a mutation score for the loader (`mutation.json`) and a speed gate (`bench/loader-gate.ts`). The speed gate loads a page of 200 blocks over 20 modules. It fails when a load imports more than 20 modules, or when the time to the last mount is over its budget.

## The mount

```ts
import { blockMounter, readTheme } from "@mark1russell7/render-page/runtime";

const read = readTheme(document.documentElement); // ok: the theme, err: the tokens that the page does not have
if (read.tag === "err") throw new Error(`the page has no ${read.error.join(", ")}`);
const mounter = blockMounter({ loader, theme: read.value, onEvent, onProblem, table }); // one mounter for one page
const block = mounter.mount(container, plan);
await block.ready; // true when the module drew the block
mounter.setTheme(nextTheme); // one update of each block, with no new mount
block.unmount(); // no node stays
```

A module exports one function of the type `Mount`. The runtime makes the shadow root and gives it to the module. The module gives back `update` and `unmount`.

- **Style.** `addStyle(css)` adds the style of the module to its root. The blocks of a page share one style sheet for each text.
- **Theme.** A theme has a scheme and the 16 tokens of `THEME_TOKENS`. Each root has them as custom properties.
- **Problems.** `onProblem` gets each problem as data, with its error record. One block that fails does not stop the others.
- **Fallback.** A block that fails names the missing part with the reason, and shows its data in the table view of the option `table`. The next plan mounts a component that threw again.
- **Telemetry.** Each mount has the span `page.block.mount`, and each update has the span `page.block.update`. Each one has a metric of its duration.

[The mount contract](https://mark1russell7.github.io/render/reference/mount/) has the types, the rules and an example of each side.

## The components of a catalog

```ts
import { mountPage, mountPlan } from "@mark1russell7/render-page/runtime";

const mounted = mountPage(container, page, {
  ...options,
  // A chart has the contract of the catalog, and each other module has the type Mount
  adapt: (mount, { view }) => (view.startsWith("chart.") ? mountPlan(mount, { css, logger }) : mount),
});
```

The catalog of `@mark1russell7/splay` has one contract for each component: `(element, { rows, props, theme, emit, logger, telemetry })` gives `update(rows, props)` and `destroy()`. `mountPlan` turns such a function into the mount of a block. A chart then needs no code for this runtime.

- **Style.** The option `css` is the text of the style sheet of the component. A style of the page does not go into the root of a block.
- **Updates.** New props or new data give one `update`. New tokens of the same scheme give none.
- **Scheme.** The contract gives the scheme only at the mount. Thus a new scheme destroys the component and mounts it again. The component then loses its own state.
- **Telemetry.** By default, the warnings, the spans and the metrics of the component go to the OpenTelemetry providers of the page.

## The telemetry of a block

```ts
import { mountPage } from "@mark1russell7/render-page/runtime";
import { nodeRing, nodeSignals } from "@mark1russell7/render-page/inspect";

const signals = nodeSignals(); // the last records of each block
trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [exportSpans, signals.spanProcessor] }));
logs.setGlobalLoggerProvider(new LoggerProvider({ processors: [exportLogs, signals.logProcessor] }));
metrics.setGlobalMeterProvider(signals.meterProvider(new MeterProvider({ readers: [exportMetrics] })));

const mounted = mountPage(container, page, options); // after the providers
if (mounted.tag === "ok") {
  const ring = nodeRing({ page: mounted.value, signals }); // a right-click on a block opens the ring
  button.addEventListener("click", () => ring.inspect("latency")); // the same panel with no ring
}
```

Each block has an id: the page and the key of the block, for example `page/latency`. Each span and each log record of the block has this id in the attribute `page.node.id`. The action Telemetry of the ring opens a panel with the context of one block and its last spans, log records and metrics. A record of another block is not there.

- **Context.** The panel shows the view, the module, the binding, the source and the actions of the block. It shows the names of the state fields that the block reads, and not their values.
- **Metrics.** The id is not an attribute of a metric, because each new value of an attribute makes a new series. The store counts the measurements of each block in the page.
- **Providers.** Set the providers before the mount of the page. The API of OpenTelemetry keeps the first provider, so give it the result of `meterProvider`.
- **Limits.** The store keeps 20 spans, 20 log records and 50 metric rows of each block, for 200 blocks. The options `limit`, `metrics` and `nodes` change these counts.
- **Your actions.** The option `actions` gives the other actions of a block. The ring shows them before Telemetry, and `onRun` gets the action of the person. A host with a ring of its own uses `TELEMETRY_ACTION` and `inspect`.
- **Keyboard.** The menu key and Shift+F10 open the ring from an element with the focus in the block. For a block with no such element, use `inspect` from a button. The key Escape closes the panel, and the focus goes back.
- **Data.** `inspectNode(page, block, signals)` gives the same facts as data, with no panel.
- **End.** Use `ring.stop()` before the unmount of the page.

Some records have no block. The first reads of `startPage` go out before the blocks are there. An instrument with a callback has no context. Two blocks with one module share its import, and its span goes to the first of them. That span needs a context manager on the page.

## Accessibility

```ts
import { blockMounter, liveRegion, pageLayout, readTheme, REDUCED_MOTION } from "@mark1russell7/render-page/runtime";

const live = liveRegion({ gapMs: 2000 }); // one polite live region for one page
const layout = pageLayout(main, page.value.layout, { onTab, tabListName: () => ({ label: "Views" }) }); // one slot for each block
const mounter = blockMounter({ loader, theme, live, onEvent, onProblem });
const slot = layout.slot("latency"); // undefined for a block that the layout does not have
if (slot !== undefined) mounter.mount(slot, plan);
matchMedia(REDUCED_MOTION).addEventListener("change", () => {
  const read = readTheme(document.documentElement);
  if (read.tag === "ok") mounter.setTheme(read.value);
});
live.announce("The read failed.", "error"); // a routine word does not replace it
```

- **Tabs.** A tabs node has the roles of a tab list: `tablist`, `tab` and `tabpanel`. The list has one tab stop. The arrow keys, Home and End move between the tabs.
- **Keys and direction.** A key with Alt, Control or Meta stays with the browser. On a page from right to left, the arrow keys go the other way.
- **Name of a tab list.** The option `tabListName` gives `{ label }` for `aria-label`, or `{ labelledBy }` for `aria-labelledby`.
- **Style of a layout.** A detached container gets the style when it comes into the document or into a shadow root.
- **Telemetry of the tabs.** Each change of a tab adds to the metric `page.layout.tab.changes`, with its cause: `click`, `key` or `host`.
- **Reading order.** The order of the nodes is the order of the layout. A row becomes a column under 600 px, and the reading order stays the same.
- **Events.** Each event of a component must have a keyboard path. Send it from a button, a link or a form control. Another element needs a role, a tab stop and a key handler.
- **Live updates.** A component gives words about a live update to `announce`. The live region of the page is polite. Its rate limit writes one text in each gap, with the newest words of the gap.
- **Errors.** `announce(words, "error")` gives the words of an error. They go first, and a routine word does not replace them.
- **Telemetry of the live region.** The metric `page.live.words` counts the announcements by their end.
- **Motion.** `readTheme` reads the reduced motion setting into the field `motion` of the theme. Under that setting, the runtime stops each CSS animation and transition of a block. A component then shows each end value at once.
- **Tests.** The browser tests do an axe check of the fixture pages, and they start each event with the keyboard only. A budget holds the load time of a page of ten blocks at the 75th percentile. A second gate compares that page with a hand-written page of the same blocks, on a slow network. The verdict comes from [`@mark1russell7/rigor-bench`](https://www.npmjs.com/package/@mark1russell7/rigor-bench). It passes only when the high end of the 95 % interval is within the budget. A unit test holds the size of the files before the first read, and it refuses an evaluator in the runtime.

## The page state

```ts
import { pageState } from "@mark1russell7/render-page/runtime";

const made = pageState(page.value, { procedures, call, onChange, onProblem }); // err: the problems of a bad page
const state = made.value;
await state.dispatch("filter", "change", { text: "ap" }); // the actions of the event, one after the other
planPage(page.value, { catalog, ...state.facts() }); // the plan of each block from the state
state.stop(); // a later answer changes nothing
```

The state of a page is in the node store of `@mark1russell7/render-node`, with no other reactive map. It uses the entry `/plain` of that package, which has no evaluator, because `page/1` evaluates no formula.

- **Nodes.** Each state field is a node. Each binding has a node of the fields that its read uses. A write of a field changes that node, and the runtime reads the binding again.
- **Actions.** An action runs through `runAction`. A set writes a field. A call runs a read procedure with `call`, the caller of the host, and writes the output to the field `into`.
- **The read rule.** The runtime applies the rule of actions at each run, and at each read of a binding with the source kind `procedure`. An adapter of the host does not replace that kind.
- **Steps.** `runStep` of the host runs each step of a binding. Its state has each declared state field, and a field with no value is `null`. An argument `{ $state }` of a source still needs a value.
- **Live sources.** With the option `follow`, a binding follows an adapter that has `subscribe`. `mountPage` sets this option.
- **Order.** The last write of a field wins. A newer call into the same field, or a set of that field, aborts the older call. The runtime drops the older answer.
- **Values.** The runtime keeps a copy of each value. It refuses an event payload that is not JSON, and no action of that event starts.
- **Writes.** The `store` is read-only for the host. Use `set`, or `batch` for many writes in one epoch. A write inside an outer batch of the store throws.
- **Telemetry.** Each run has the span `page.action.run`, and each read of a binding has the span `page.binding.read`. The call runs in the span of its action. Each problem gives one error record to `onProblem`.

## More

- [The site](https://mark1russell7.github.io/render/): the guide, live demos and the viewer.
- [The repository](https://github.com/mark1russell7/render): the source and the tests.

The package is ESM, has TypeScript declarations, and works in Node.js 22.12 or later and in browsers. The license is MIT.
