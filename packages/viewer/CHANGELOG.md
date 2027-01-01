# Changelog

## 0.10.4

### Patch Changes

- ea42701: The `Optional` of render comes from `@mark1russell7/optional`. `@mark1russell7/render-optional` gives the same types and functions from that package, and the packages of render that use an `Optional` import it directly. `@mark1russell7/render-biblo` and `@mark1russell7/render-viewer` do not need it at run time, so they lose the dependency. No type and no result changes.
- Updated dependencies [ea42701]
  - @mark1russell7/render-dsl@0.8.3
  - @mark1russell7/render-node@0.8.4
  - @mark1russell7/render-splay@0.8.4
  - @mark1russell7/render-biblo@0.8.4

## 0.10.3

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-biblo@0.8.3
  - @mark1russell7/render-dsl@0.8.2
  - @mark1russell7/render-node@0.8.3
  - @mark1russell7/render-optional@0.1.2
  - @mark1russell7/render-splay@0.8.3

## 0.10.2

### Patch Changes

- 0193854: The range of each package of this repository in `dependencies` is a caret range (`^`), and not one exact version. An app that installs two packages of this repository can then get one copy of a shared package.
- Updated dependencies [0193854]
  - @mark1russell7/render-biblo@0.8.2
  - @mark1russell7/render-dsl@0.8.1
  - @mark1russell7/render-node@0.8.2
  - @mark1russell7/render-splay@0.8.2

## 0.10.1

### Patch Changes

- Updated dependencies [e912d51]
  - @mark1russell7/render-node@0.8.1
  - @mark1russell7/render-biblo@0.8.1
  - @mark1russell7/render-splay@0.8.1

## 0.10.0

### Minor Changes

- ac0037f: The range of `@mark1russell7/coeval` is `^0.42.0`. The formula language uses options of its syntax kit that `0.39` does not have.
  
  MINOR: the old range does not hold the new version, and the public types name `@mark1russell7/coeval`.

### Patch Changes

- Updated dependencies [ac0037f]
- Updated dependencies [ac0037f]
  - @mark1russell7/render-biblo@0.8.0
  - @mark1russell7/render-dsl@0.8.0
  - @mark1russell7/render-node@0.8.0
  - @mark1russell7/render-splay@0.8.0

## 0.9.4

### Patch Changes

- Updated dependencies [bb96021]
  - @mark1russell7/render-node@0.7.4
  - @mark1russell7/render-biblo@0.7.4
  - @mark1russell7/render-splay@0.7.4

## 0.9.3

### Patch Changes

- Updated dependencies [12ae878]
  - @mark1russell7/render-node@0.7.3
  - @mark1russell7/render-dsl@0.7.2
  - @mark1russell7/render-biblo@0.7.3
  - @mark1russell7/render-splay@0.7.3

## 0.9.2

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-node@0.7.2
  - @mark1russell7/render-biblo@0.7.2
  - @mark1russell7/render-splay@0.7.2

## 0.9.1

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-biblo@0.7.1
  - @mark1russell7/render-dsl@0.7.1
  - @mark1russell7/render-node@0.7.1
  - @mark1russell7/render-optional@0.1.1
  - @mark1russell7/render-splay@0.7.1

## 0.9.0

The release train changes the range of `@mark1russell7/packing` to a version outside the old range. The public types name @mark1russell7/packing, so its new version outside the old range can change them.

### Breaking

- The range `^0.19.0` of `@mark1russell7/packing` in `dependencies` does not hold `0.20.0`, so it changes.

## 0.8.0

The release train changes the range of `@mark1russell7/coeval` to a version outside the old range. The public types name @mark1russell7/coeval, so its new version outside the old range can change them.

### Breaking

- The range `^0.38.0` of `@mark1russell7/coeval` in `dependencies` does not hold `0.39.0`, so it changes.

## 0.7.1

This version changes no code of the package, so it is a patch version.

### Fixed

- The style sheet ships in `build/styles.css`, next to the module, and the export `./styles.css` points at it. The import `@mark1russell7/render-viewer/styles.css` does not change.

## 0.7.0

The release train changes the range of `@mark1russell7/coeval` to a version outside the old range. The public types name @mark1russell7/coeval, so its new version outside the old range can change them.

### Breaking

- The range `^0.37.0` of `@mark1russell7/coeval` in `dependencies` does not hold `0.38.0`, so it changes.

## 0.6.0

The release train changes the range of `@mark1russell7/coeval` to a version outside the old range. The public types name @mark1russell7/coeval, so its new version outside the old range can change them.

### Breaking

- The range `^0.36.1` of `@mark1russell7/coeval` in `dependencies` does not hold `0.37.0`, so it changes.

## 0.5.0

The release train changes the range of `@mark1russell7/coeval`, `@mark1russell7/packing` to a version outside the old range. The public types name @mark1russell7/coeval, @mark1russell7/packing, so its new version outside the old range can change them.

### Breaking

- The range `^0.7.0` of `@mark1russell7/coeval` in `dependencies` does not hold `0.36.1`, so it changes.
- The range `^0.1.2` of `@mark1russell7/packing` in `dependencies` does not hold `0.19.0`, so it changes.

## 0.4.1

- The viewer imports `@mark1russell7/packing` directly, and `@mark1russell7/packing` is a dependency of the viewer. No change to the API of the viewer. (#46)

## 0.3.0

- Breaking: the atom `element` makes only the tags of a list for text and layout, with only the props of a list. It removes the event handlers, `dangerouslySetInnerHTML`, `srcDoc` and each `href` or `src` with an unsafe scheme, for example `javascript:`. Before, an imported session started a script (R-60, #19). A render method of your own that gave an event handler or another tag to `element` loses it. Thus this version is a MINOR change.

## 0.2.2

- The dependencies of render 0.2.2, and `@mark1russell7/coeval` `^0.6.3`. No change to the API of the viewer. (#16)

## 0.2.1

- The dependencies of render 0.2.1, and `@mark1russell7/coeval` `^0.4.3`. No change to the API of the viewer. (#14)

## 0.2.0

- Breaking: the expressions of the type graph are coeval documents. The edits of a literal, a reference, an op and a formula give documents. A value dropped into the arguments of a method is a literal argument. (#13)
- New: the atom `exprFormView` shows a construct, for example `if` or `fn`: its kind, its data and each part with its key. (#13)
- An edit of a reference keeps its root, thus a parameter of a `fn` stays a parameter. An edit of an op name gives an op application, also for the name `if`. (#13)
- The dependencies `render-dsl`, `render-node`, `render-biblo` and `render-splay` 0.2.0, and `@mark1russell7/coeval` `^0.4.0`. (#13)

## 0.1.1

- New: the card of a class in the type graph takes coeval documents in place of expressions: in a cell, in a binding and in a method. The class gets the tree of the IR of each document. (#11)
- The dependencies `render-dsl`, `render-node`, `render-biblo` and `render-splay` are 0.1.1, and `render-pack` is 0.1.1. (#11)

## 0.1.0

- The first release: the React viewer, with the type graph, the canvas, summaries, formulas, undo and saved sessions.
