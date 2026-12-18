---
"@mark1russell7/render-page": patch
---

The entry `/runtime` has `pageState`. It keeps the state of a page in the node store of `@mark1russell7/render-node`, and it runs the actions of the page. A call runs only a read procedure, and its output goes to the field `into`. A binding reads again when a field that it uses changes, and the last write of a field wins. The store is read-only for the host, and `batch` makes many writes one epoch.

The change adds exports only, so the version is a PATCH before 1.0.0.
