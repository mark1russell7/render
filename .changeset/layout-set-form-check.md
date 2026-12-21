---
"@mark1russell7/render-page": patch
---

A `layout.set` change with a layout that is not a layout node is now a problem of the change. Before, `applyChanges` threw a `TypeError` for a later `block.remove`, `block.move` or `block.add` in the same list, and a stored proposal with such a change broke the replay.

- `changeProblems` and `isPageChange` check the form of the layout of `layout.set`: the kinds of its nodes, its depth and the text of each block key.
- A place in a layout that is not a record gives a problem, not a throw.
