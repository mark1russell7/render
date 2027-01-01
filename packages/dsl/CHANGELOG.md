# Changelog

## 0.8.3

### Patch Changes

- ea42701: The `Optional` of render comes from `@mark1russell7/optional`. `@mark1russell7/render-optional` gives the same types and functions from that package, and the packages of render that use an `Optional` import it directly. `@mark1russell7/render-biblo` and `@mark1russell7/render-viewer` do not need it at run time, so they lose the dependency. No type and no result changes.

## 0.8.2

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
  - @mark1russell7/render-optional@0.1.2

## 0.8.1

### Patch Changes

- 0193854: The range of each package of this repository in `dependencies` is a caret range (`^`), and not one exact version. An app that installs two packages of this repository can then get one copy of a shared package.

## 0.8.0

### Breaking

- `parseExpr` gives other messages, and it refuses a form with the wrong arguments, for example `if(x)`. The limit of the levels of a text is 512, and not 1000.
- `formatExpr` writes a space after each comma of a list.
- The range of `@mark1russell7/coeval` is `^0.42.0`, and the public types name that package.

### Minor Changes

- ac0037f: The range of `@mark1russell7/coeval` is `^0.42.0`. The formula language uses options of its syntax kit that `0.39` does not have.
  
  MINOR: the old range does not hold the new version, and the public types name `@mark1russell7/coeval`.
- ac0037f: The formula language is a profile of the syntax kit of coeval. The new export `FORMULA_SYNTAX` is the profile, and a failure of `parseExpr` has the new field `issues` with each fault of the text.
  
  `formatExpr` writes a space after each comma of a list, for example `[1, "x"]`. `parseExpr` gives other messages, and it refuses a form with the wrong arguments, for example `if(x)`. The text has a limit of 512 levels, and not 1000.
  
  MINOR: before 1.0.0, a change of behavior is a MINOR.

## 0.7.2

### Patch Changes

- 12ae878: A page document loads faster.
  
  - `@mark1russell7/render-page/start` has `startPage`. It starts the first read of each binding while the runtime loads, and then it mounts the page as `mountPage` does.
  - `@mark1russell7/render-node/plain` has `plainStore`: the node store for literals, references and records, with no evaluator. The page state uses it.
  - `mountPage` checks the page one time, and not two times.
  - A bundler can drop the evaluator from a page that uses only the builders of `@mark1russell7/render-dsl`.
  
  PATCH: new entries only, before 1.0.0.

## 0.7.1

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).
- Updated dependencies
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

- The dependency `@mark1russell7/coeval` is `^0.6.3`. The releases 0.5.0 to 0.6.3 of the kernel do not change a result of dsl. No change to the API of dsl. (#16)

## 0.2.1

- `partsOf` reads a document with `partsOf` of the kernel. Its API does not change. (#14)
- The machine of `machineOf` has the hook `known` of the kernel (`formulaKnown`). Thus `check` with it gives `#NAME?` for an unknown op, as an evaluation does. `checkExpr` has no registry, thus it does not check the op names. (#14)
- The parameters of a `fn` are a list of different texts (coeval 0.4.3). Another `fn` construct is not a valid expression, and its evaluation gives `bad-form` with the reason of the check. (#14)
- An endless recursion gives a `bad-expr` issue, not `op-threw` (coeval 0.4.2). (#14)
- The dependency `@mark1russell7/coeval` is `^0.4.3`. (#14)

## 0.2.0

- Breaking: an expression is a coeval document (`Expr` is the envelope of coeval). The tagged IR (`Lit`, `Ref`, `App`) is removed. `lit`, `ref`, `app` and `record` write the canonical documents. (#13)
- Breaking: the kernel of coeval evaluates each expression (decision D13 of coeval). The interpreter, `deps`, `forEachFreeRef`, `mapFreeRefs`, `fnParams`, `exprEquals`, `MAX_EXPR_DEPTH`, `specialForms`, `toDocument`, `fromDocument`, `isExprDocument`, `asExpr` and `ExprDocument` are removed. Use `refsOf`, `mapRefs`, `check` and `docEquals` of `@mark1russell7/coeval` with `renderWorld`. (#13)
- Breaking: `if`, `and` and `or` are the constructs of the kernel. The documents of version 0.1.1 still evaluate. A failure in the body of a `fn` fails the op that calls the function. (#13)
- New: `machineOf`, `plannerOf`, `renderWorld`, `NO_VALUE`, `checkExpr`, `evaluateIn`, `resolverThing`, `issuesOf`, `isLiteral`, `literalOf` and `opOf`. (#13)
- New: `partsOf` splits a document into the parts of its kind, with `splitParts` of the kernel. `isExprPart` and `checkExpr(doc, { names: "any" })` accept a part that reads a parameter of a `fn` around it. (#13)
- `parseExpr` gives a document, and `formatExpr` reads one. A part that the text cannot write, for example a `let`, gives `…`. (#13)
- The dependency `@mark1russell7/coeval` is `^0.4.0`. (#13)

## 0.1.1

- New: the coeval documents of the IR, the interchange form of an expression (decision D12 of coeval). `toDocument` writes the document of an expression, and `fromDocument` reads it. `fromDocument(toDocument(e))` gives `e` again, also after JSON text. (#11)
- New: `isExprDocument` checks a full document, and `asExpr` reads a document at a boundary that takes both forms. The type `ExprDocument` is the envelope of coeval. (#11)
- New: `evaluate` takes a document in place of an expression. A document that is not valid gives `none` with a `bad-expr` issue that tells the problem and its place. (#11)
- A new dependency: `@mark1russell7/coeval` `^0.1.0`. (#11)

## 0.1.0

- The first release: the IR, its static analysis, the total interpreter and the formula language.
