# Changelog

## 0.8.4

### Patch Changes

- ea42701: The `Optional` of render comes from `@mark1russell7/optional`. `@mark1russell7/render-optional` gives the same types and functions from that package, and the packages of render that use an `Optional` import it directly. `@mark1russell7/render-biblo` and `@mark1russell7/render-viewer` do not need it at run time, so they lose the dependency. No type and no result changes.
- Updated dependencies [ea42701]
  - @mark1russell7/render-dsl@0.8.3
  - @mark1russell7/render-node@0.8.4

## 0.8.3

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-dsl@0.8.2
  - @mark1russell7/render-node@0.8.3
  - @mark1russell7/render-optional@0.1.2

## 0.8.2

### Patch Changes

- 0193854: The range of each package of this repository in `dependencies` is a caret range (`^`), and not one exact version. An app that installs two packages of this repository can then get one copy of a shared package.
- Updated dependencies [0193854]
  - @mark1russell7/render-dsl@0.8.1
  - @mark1russell7/render-node@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies [e912d51]
  - @mark1russell7/render-node@0.8.1

## 0.8.0

### Minor Changes

- ac0037f: The range of `@mark1russell7/coeval` is `^0.42.0`. The formula language uses options of its syntax kit that `0.39` does not have.
  
  MINOR: the old range does not hold the new version, and the public types name `@mark1russell7/coeval`.

### Patch Changes

- Updated dependencies [ac0037f]
- Updated dependencies [ac0037f]
  - @mark1russell7/render-dsl@0.8.0
  - @mark1russell7/render-node@0.8.0

## 0.7.4

### Patch Changes

- Updated dependencies [bb96021]
  - @mark1russell7/render-node@0.7.4

## 0.7.3

### Patch Changes

- Updated dependencies [12ae878]
  - @mark1russell7/render-node@0.7.3
  - @mark1russell7/render-dsl@0.7.2

## 0.7.2

### Patch Changes

- Updated dependencies
  - @mark1russell7/render-node@0.7.2

## 0.7.1

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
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

- The dependencies `render-dsl` and `render-node` 0.2.2, and `@mark1russell7/coeval` `^0.6.3`. No change to the API of biblo. (#16)

## 0.2.1

- `updateClass` compares a host value of a document, for example a date, by identity (`docEquals` of coeval 0.4.3). Thus a cell with an edit keeps the edit, also when the edit has an equal date. (#14)
- The dependencies `render-dsl` and `render-node` 0.2.1, and `@mark1russell7/coeval` `^0.4.3`. (#14)

## 0.2.0

- Breaking: a class is data. Its expressions are coeval documents, and `registerClass`, `registerTrait`, `updateClass` and `instantiate` keep them as they are. `CellDef` and `ComponentClass` have no type parameter. (#13)
- An instance scopes its cells with `mapRefs` of the kernel, and `updateClass` compares the expressions with `docEquals`. (#13)
- The dependencies `render-dsl` and `render-node` 0.2.0, and `@mark1russell7/coeval` `^0.4.0`. (#13)

## 0.1.1

- New: a class from data can have coeval documents in place of expressions. `registerClass`, `registerClasses` and `updateClass` read the expression and the bindings of each cell into the IR, and each method that is a valid document. `registerTrait` reads the methods, and `instantiate` reads the bindings. A class without documents stays the same object. (#11)
- `CellDef` and `ComponentClass` have a type parameter for the form of the expressions. Its default is `Expr`, thus the types without a parameter do not change. (#11)

## 0.1.0

- The first release: the class registry, the instance store, the traits and the class-level `NodeOps`.
