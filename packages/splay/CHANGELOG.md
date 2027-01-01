# Changelog

## 0.8.4

### Patch Changes

- ea42701: The `Optional` of render comes from `@mark1russell7/optional`. `@mark1russell7/render-optional` gives the same types and functions from that package, and the packages of render that use an `Optional` import it directly. `@mark1russell7/render-biblo` and `@mark1russell7/render-viewer` do not need it at run time, so they lose the dependency. No type and no result changes.
- Updated dependencies [ea42701]
  - @mark1russell7/render-dsl@0.8.3
  - @mark1russell7/render-node@0.8.4
  - @mark1russell7/render-biblo@0.8.4

## 0.8.3

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-biblo@0.8.3
  - @mark1russell7/render-dsl@0.8.2
  - @mark1russell7/render-node@0.8.3
  - @mark1russell7/render-optional@0.1.2

## 0.8.2

### Patch Changes

- 0193854: The range of each package of this repository in `dependencies` is a caret range (`^`), and not one exact version. An app that installs two packages of this repository can then get one copy of a shared package.
- Updated dependencies [0193854]
  - @mark1russell7/render-biblo@0.8.2
  - @mark1russell7/render-dsl@0.8.1
  - @mark1russell7/render-node@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies [e912d51]
  - @mark1russell7/render-node@0.8.1
  - @mark1russell7/render-biblo@0.8.1

## 0.8.0

### Minor Changes

- ac0037f: The range of `@mark1russell7/coeval` is `^0.42.0`. The formula language uses options of its syntax kit that `0.39` does not have.
  
  MINOR: the old range does not hold the new version, and the public types name `@mark1russell7/coeval`.

### Patch Changes

- Updated dependencies [ac0037f]
- Updated dependencies [ac0037f]
  - @mark1russell7/render-biblo@0.8.0
  - @mark1russell7/render-dsl@0.8.0
  - @mark1russell7/render-node@0.8.0

## 0.7.4

### Patch Changes

- Updated dependencies [bb96021]
  - @mark1russell7/render-node@0.7.4
  - @mark1russell7/render-biblo@0.7.4

## 0.7.3

### Patch Changes

- Updated dependencies [12ae878]
  - @mark1russell7/render-node@0.7.3
  - @mark1russell7/render-dsl@0.7.2
  - @mark1russell7/render-biblo@0.7.3

## 0.7.2

### Patch Changes

- Updated dependencies
  - @mark1russell7/render-node@0.7.2
  - @mark1russell7/render-biblo@0.7.2

## 0.7.1

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-biblo@0.7.1
  - @mark1russell7/render-dsl@0.7.1
  - @mark1russell7/render-node@0.7.1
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

- The dependencies `render-dsl`, `render-node` and `render-biblo` 0.2.2, and `@mark1russell7/coeval` `^0.6.3`. No change to the API of splay. (#16)

## 0.2.1

- The dependencies `render-dsl`, `render-node` and `render-biblo` 0.2.1, and `@mark1russell7/coeval` `^0.4.3`. No change to the API of splay. (#14)

## 0.2.0

- Breaking: an expression method is a coeval document, and the kernel evaluates it. `exprClassFor` sends each valid document to `ExprLit`, `ExprRef`, `ExprApp` or the new `ExprForm` (another construct, for example `if` or `fn`). An argument of an `ExprApp` that is a bare literal gets the class of its value. (#13)
- New: the class `ExprForm` and the atom `hydrateParts`. Each part of a construct is a child, by the split of the kernel (`partsOf`). The body of a `fn` is a tree, and its references to the parameters are `ExprRef` instances. (#13)
- The ops of hydration are kept for each kit, biblo and store, thus the plans of the hydrate methods compile one time. (#13)
- The dependencies `render-dsl`, `render-node` and `render-biblo` 0.2.0, and `@mark1russell7/coeval` `^0.4.0`. (#13)

## 0.1.1

- The dependencies `render-dsl`, `render-node` and `render-biblo` are 0.1.1, thus a class that splay registers can have coeval documents. No change to the API of splay. (#11)

## 0.1.0

- The first release: hydrate, splay and dehydrate, the level of detail, the standard classes and the standard ops.
