# @mark1russell7/render-page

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
