---
"@mark1russell7/render-page": patch
---

The step runner of a page state gets each declared state field. A field with no value is `null`, and before it was absent. So a step can tell "no value" from a name that the page does not have. The arguments of a source do not change: `{ $state }` of a field with no value is still an error.
