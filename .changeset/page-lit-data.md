---
"@mark1russell7/render-page": patch
---

Props, rows and initial values accept a literal document: `{ "type": "lit", "value": ... }`. It is the escape for plain data with the form of an envelope, for example a row `{ "type": "cpu", "value": 3 }`. Before this change, a page had no form for such data. The draw plan, the page state and the write check use the plain data. The new function `plainData` gives it to other readers.

The change adds an export and accepts more pages, so the version is a PATCH before 1.0.0.
