---
"@mark1russell7/render-page": patch
---

A page draws the components of a catalog. `mountPlan` of the entry `/runtime` turns a component with the contract of `@mark1russell7/splay/catalog` into the mount of a block. The new option `adapt` of `mountPage`, `startPage` and `blockMounter` tells which modules need it.

A block also writes the style sheets of its new root one time, and not two times.

PATCH: new exports and an optional option only, before 1.0.0.
