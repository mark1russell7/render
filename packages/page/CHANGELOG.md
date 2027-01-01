# @mark1russell7/render-page

## 0.6.0

### Minor Changes

- 5eadd43: The package needs Node.js 22.19 or later, and not 22.12, because its new dependency `@mark1russell7/service` needs that version. The rate limit of the live region uses `throttle` of that package, and the local throttle is gone. When a timer of the browser ends too early, the next text waits for the rest of the gap.

## 0.5.4

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-context-pool@0.2.5
  - @mark1russell7/render-dsl@0.8.2
  - @mark1russell7/render-node@0.8.3

## 0.5.3

### Patch Changes

- 0193854: The range of each package of this repository in `dependencies` is a caret range (`^`), and not one exact version. An app that installs two packages of this repository can then get one copy of a shared package.
- Updated dependencies [0193854]
  - @mark1russell7/render-dsl@0.8.1
  - @mark1russell7/render-node@0.8.2

## 0.5.2

### Patch Changes

- Updated dependencies [e912d51]
  - @mark1russell7/render-node@0.8.1

## 0.5.1

### Patch Changes

- 6398199: The runtime takes the color scheme from the page and not from the setting of the system. `readTheme` reads `color-scheme` of the page. When that property does not name one scheme, the scheme is dark when `--bg` is darker than `--ink`. Before, a page with only light colors got the scheme `dark` on a system with a dark setting.

## 0.5.0

### Minor Changes

- ac0037f: The range of `@mark1russell7/coeval` is `^0.42.0`. The formula language uses options of its syntax kit that `0.39` does not have.
  
  MINOR: the old range does not hold the new version, and the public types name `@mark1russell7/coeval`.

### Patch Changes

- ac0037f: The telemetry of one block of a page.
  
  - Each span and each log record of a block has the id of its node in the attribute `page.node.id`. A component gets a tracer, a meter and a logger that are bound to its node.
  - The new entry `/inspect` has `nodeSignals`, the store of the last records of each node. `nodeRing` adds the action Telemetry to an action ring on each block. The action opens a panel with the context and the records of that block only.
  - A mounted page has `value`, `plan(block)` and `nodeId(block)`. The mount input has `node`.
  - The package uses `@mark1russell7/otel-ts` 0.19.
- ac0037f: The step runner of a page state gets each declared state field. A field with no value is `null`, and before it was absent. So a step can tell "no value" from a name that the page does not have. The arguments of a source do not change: `{ $state }` of a field with no value is still an error.
- Updated dependencies [ac0037f]
- Updated dependencies [ac0037f]
  - @mark1russell7/render-dsl@0.8.0
  - @mark1russell7/render-node@0.8.0

## 0.4.7

### Patch Changes

- bb96021: The package comes from a build with newer versions of the build tools. Its API does not change.
- Updated dependencies [bb96021]
  - @mark1russell7/render-context-pool@0.2.4
  - @mark1russell7/render-node@0.7.4

## 0.4.6

### Patch Changes

- Updated dependencies [680f135]
  - @mark1russell7/render-context-pool@0.2.3

## 0.4.5

### Patch Changes

- 12ae878: A page document loads faster.
  
  - `@mark1russell7/render-page/start` has `startPage`. It starts the first read of each binding while the runtime loads, and then it mounts the page as `mountPage` does.
  - `@mark1russell7/render-node/plain` has `plainStore`: the node store for literals, references and records, with no evaluator. The page state uses it.
  - `mountPage` checks the page one time, and not two times.
  - A bundler can drop the evaluator from a page that uses only the builders of `@mark1russell7/render-dsl`.
  
  PATCH: new entries only, before 1.0.0.
- 12ae878: A page draws the components of a catalog. `mountPlan` of the entry `/runtime` turns a component with the contract of `@mark1russell7/splay/catalog` into the mount of a block. The new option `adapt` of `mountPage`, `startPage` and `blockMounter` tells which modules need it.
  
  A block also writes the style sheets of its new root one time, and not two times.
  
  PATCH: new exports and an optional option only, before 1.0.0.
- 12ae878: The entry `/runtime` has `mountPage`: one function draws a page document and keeps it current. It joins the page state, the draw plans, the loader, the mounter, the layout, the live region and the theme. A change of the state draws only the blocks that depend on it.
  
  - `followTheme` gives the theme of a page and each change of it.
  - `pageState` has the option `follow`: a binding follows an adapter that has `subscribe`. The default stays one read.
  - The mark of a failed call has the words of the error record, after the redaction of secrets.
  
  PATCH: new exports and optional options only, before 1.0.0.
- Updated dependencies [12ae878]
  - @mark1russell7/render-node@0.7.3
  - @mark1russell7/render-dsl@0.7.2

## 0.4.4

### Patch Changes

- 270f06f: A `layout.set` change with a layout that is not a layout node is now a problem of the change. Before, `applyChanges` threw a `TypeError` for a later `block.remove`, `block.move` or `block.add` in the same list, and a stored proposal with such a change broke the replay.
  
  - `changeProblems` and `isPageChange` check the form of the layout of `layout.set`: the kinds of its nodes, its depth and the text of each block key.
  - A place in a layout that is not a record gives a problem, not a throw.

## 0.4.3

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).

## 0.4.2

### Patch Changes

- e1a0abd: Fixes of the tabs and the live region of a page.
  
  - An arrow key, Home or End with Alt, Control or Meta stays with the browser. Before, Alt+ArrowLeft selected a tab and stopped the step back of the browser.
  - On a page from right to left, the arrow keys of a tab list go the other way. `tabKeyTarget` has the new optional parameter `rtl`.
  - The new option `tabListName` of `pageLayout` gives a tab list its name.
  - A layout in a detached container gets its style when it comes into the document or into a shadow root.
  - The new optional `priority` of `announce` gives the words of an error. A routine word does not replace them.
  - The unit of the metric `page.live.words` is `{announcement}`, because it counts announcements and not words.
  - The new metric `page.layout.tab.changes` counts the changes of a tab by their cause.
  - The examples of the README type-check.
- Updated dependencies [ac25c1c]
  - @mark1russell7/render-context-pool@0.2.2

## 0.4.1

### Patch Changes

- 11a13fe: Props, rows and initial values accept a literal document: `{ "type": "lit", "value": ... }`. It is the escape for plain data with the form of an envelope, for example a row `{ "type": "cpu", "value": 3 }`. Before this change, a page had no form for such data. The draw plan, the page state and the write check use the plain data. The new function `plainData` gives it to other readers.
  
  The change adds an export and accepts more pages, so the version is a PATCH before 1.0.0.

## 0.4.0

### Minor Changes

- 3174505: The entry `/runtime` has the accessibility parts of a page.
  
  - `pageLayout` draws the rows, the columns and the tabs of a layout, with a slot for each block. The tabs have the roles of a tab list. The arrow keys, Home and End move between the tabs. The order of the nodes is the order of the layout, so the reading order stays correct when a row becomes a column.
  - `liveRegion` adds the polite live region of a page. It has a rate limit: one text in each gap, and only the newest words of a gap. The new function `announce` of `MountInput` gives words to it, through the new option `live` of `blockMounter`. The metric `page.live.words` counts the words by their end.
  - The theme has the new field `motion`. `readTheme` reads the reduced motion setting, and the theme sheet stops each CSS animation and transition of a block under that setting.
  
  `MountInput` has the new field `announce`. Code that makes a `MountInput` by hand must set it, so the version is a MINOR before 1.0.0.

## 0.3.1

### Patch Changes

- a605f1c: The entry `/runtime` has `pageState`. It keeps the state of a page in the node store of `@mark1russell7/render-node`, and it runs the actions of the page. A call runs only a read procedure, and its output goes to the field `into`. A binding reads again when a field that it uses changes, and the last write of a field wins. The store is read-only for the host, and `batch` makes many writes one epoch.
  
  The change adds exports only, so the version is a PATCH before 1.0.0.

## 0.3.0

### Minor Changes

- 6d0941c: A block that fails shows a fallback and leaves no empty space. The fallback names the missing part with the reason. With the new option `table` of `blockMounter`, it also shows the data of the block in the table view of the catalog. The error goes to `onProblem` as one error record, and nothing goes on the console.
  
  A component whose update threw stops, and the next plan mounts it again. Before this change, the runtime removed a block whose mount failed, and it kept a component whose update threw. So the version is a MINOR before 1.0.0.

## 0.2.0

### Minor Changes

- 2a5cf48: A new entry `/runtime` loads the modules of a draw plan. `moduleLoader` imports each module and version one time, and it gives a typed problem for a module that does not load. `preloadLinks` and `addPreloadLinks` give the `modulepreload` links of a page. Each import has a span, and each problem has an error record.
  
  `DrawPlan` has the new fields `version` and `slot`. `MissingPlan` and `HiddenPlan` have the new field `slot`. Code that makes these records by hand must set the new fields, so the version is a MINOR before 1.0.0.
- 5cf032b: The entry `/runtime` mounts the blocks of a page. `blockMounter` gives each module its own shadow root by the mount contract: the types `Mount`, `MountInput` and `Mounted`. A theme change is one update of each block, with no new mount. `readTheme` reads the theme from the tokens of a page, and `THEME_TOKENS` has their names. Each mount and each update has a span and a metric, and each problem has an error record.

## 0.1.1

### Patch Changes

- Updated dependencies
  - @mark1russell7/render-context-pool@0.2.1
