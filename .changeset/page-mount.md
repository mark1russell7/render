---
"@mark1russell7/render-page": patch
---

The entry `/runtime` has `mountPage`: one function draws a page document and keeps it current. It joins the page state, the draw plans, the loader, the mounter, the layout, the live region and the theme. A change of the state draws only the blocks that depend on it.

- `followTheme` gives the theme of a page and each change of it.
- `pageState` has the option `follow`: a binding follows an adapter that has `subscribe`. The default stays one read.
- The mark of a failed call has the words of the error record, after the redaction of secrets.

PATCH: new exports and optional options only, before 1.0.0.
