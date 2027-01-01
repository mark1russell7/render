---
"@mark1russell7/render-optional": patch
"@mark1russell7/render-dsl": patch
"@mark1russell7/render-node": patch
"@mark1russell7/render-seat": patch
"@mark1russell7/render-splay": patch
"@mark1russell7/render-biblo": patch
"@mark1russell7/render-viewer": patch
---

The `Optional` of render comes from `@mark1russell7/optional`. `@mark1russell7/render-optional` gives the same types and functions from that package, and the packages of render that use an `Optional` import it directly. `@mark1russell7/render-biblo` and `@mark1russell7/render-viewer` do not need it at run time, so they lose the dependency. No type and no result changes.
