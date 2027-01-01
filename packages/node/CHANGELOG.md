# Changelog

## 0.8.4

### Patch Changes

- ea42701: The `Optional` of render comes from `@mark1russell7/optional`. `@mark1russell7/render-optional` gives the same types and functions from that package, and the packages of render that use an `Optional` import it directly. `@mark1russell7/render-biblo` and `@mark1russell7/render-viewer` do not need it at run time, so they lose the dependency. No type and no result changes.
- Updated dependencies [ea42701]
  - @mark1russell7/render-dsl@0.8.3

## 0.8.3

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-dsl@0.8.2
  - @mark1russell7/render-optional@0.1.2

## 0.8.2

### Patch Changes

- 0193854: The range of each package of this repository in `dependencies` is a caret range (`^`), and not one exact version. An app that installs two packages of this repository can then get one copy of a shared package.
- Updated dependencies [0193854]
  - @mark1russell7/render-dsl@0.8.1

## 0.8.1

### Patch Changes

- e912d51: The new entries `/signals/angular` and `/signals/preact` have one signal interface: `signal`, `computed`, `effect`, `ownedEffect`, `untracked`, `isSignal` and `bindEffectRoot`. Code with no framework runs in the one reactive graph of its host, and the build of the host selects the entry. `@angular/core` and `@preact/signals-core` are optional peer dependencies. PATCH: two new entries before 1.0.0.

## 0.8.0

### Minor Changes

- ac0037f: The range of `@mark1russell7/coeval` is `^0.42.0`. The formula language uses options of its syntax kit that `0.39` does not have.
  
  MINOR: the old range does not hold the new version, and the public types name `@mark1russell7/coeval`.

### Patch Changes

- Updated dependencies [ac0037f]
- Updated dependencies [ac0037f]
  - @mark1russell7/render-dsl@0.8.0

## 0.7.4

### Patch Changes

- bb96021: The package comes from a build with newer versions of the build tools. Its API does not change.

## 0.7.3

### Patch Changes

- 12ae878: A page document loads faster.
  
  - `@mark1russell7/render-page/start` has `startPage`. It starts the first read of each binding while the runtime loads, and then it mounts the page as `mountPage` does.
  - `@mark1russell7/render-node/plain` has `plainStore`: the node store for literals, references and records, with no evaluator. The page state uses it.
  - `mountPage` checks the page one time, and not two times.
  - A bundler can drop the evaluator from a page that uses only the builders of `@mark1russell7/render-dsl`.
  
  PATCH: new entries only, before 1.0.0.
- Updated dependencies [12ae878]
  - @mark1russell7/render-dsl@0.7.2

## 0.7.2

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).

## 0.7.1

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-dsl@0.7.1
  - @mark1russell7/render-optional@0.1.1

## 0.7.0

The release train changes the range of `@mark1russell7/coeval` to a version outside the old range. The public types name @mark1russell7/coeval, so its new version outside the old range can change them.

### Breaking

- The range `^0.38.0` of `@mark1russell7/coeval` in `dependencies` does not hold `0.39.0`, so it changes.

## 0.6.0

The release train changes the range of `@mark1russell7/coeval` to a version outside the old range. The public types name @mark1russell7/coeval, so its new version outside the old range can change them.

### Breaking

- The range `^0.37.0` of `@mark1russell7/coeval` in `dependencies` does not hold `0.38.0`, so it changes.

## 0.5.0

The release train changes the range of `@mark1russell7/coeval` to a version outside the old range. The public types name @mark1russell7/coeval, so its new version outside the old range can change them.

### Breaking

- The range `^0.36.1` of `@mark1russell7/coeval` in `dependencies` does not hold `0.37.0`, so it changes.

## 0.4.0

The release train changes the range of `@mark1russell7/coeval` to a version outside the old range. The public types name @mark1russell7/coeval, so its new version outside the old range can change them.

### Breaking

- The range `^0.7.0` of `@mark1russell7/coeval` in `dependencies` does not hold `0.36.1`, so it changes.

## 0.2.2

- The dependency `render-dsl` 0.2.2, and `@mark1russell7/coeval` `^0.6.3`. No change to the API of node. (#16)

## 0.2.1

- The dependency `render-dsl` 0.2.1, and `@mark1russell7/coeval` `^0.4.3`. No change to the API of node. (#14)

## 0.2.0

- Breaking: the expression of a node is a coeval document, and the kernel of coeval evaluates it. A node compiles its expression one time at a write, and each epoch evaluates the plan. `addNode` and `setExpr` take an `Expr` (a document). (#13)
- The store is the host thing of the root `world`: the kernel gives each path to the `deref` op in one call. A store value with the shape of a reference stays a value. (#13)
- The reads of a node are its free `world` references (`refsOf` of the kernel). New: `readsOf` and the type `DepPath`. The expression of a container is a `record` construct. (#13)
- The dependencies `render-dsl` 0.2.0 and `@mark1russell7/coeval` `^0.4.0`. (#13)

## 0.1.1

- New: `addNode` and `setExpr` take a coeval document in place of an expression. The node keeps the tree of the IR. A document that is not valid gives `none`, as a malformed tree does. (#11)

## 0.1.0

- The first release: the reactive store, the ordered epochs and the `NodeOps` extension points.
