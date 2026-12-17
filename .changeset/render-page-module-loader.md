---
"@mark1russell7/render-page": minor
---

A new entry `/runtime` loads the modules of a draw plan. `moduleLoader` imports each module and version one time, and it gives a typed problem for a module that does not load. `preloadLinks` and `addPreloadLinks` give the `modulepreload` links of a page. Each import has a span, and each problem has an error record.

`DrawPlan` has the new fields `version` and `slot`. `MissingPlan` and `HiddenPlan` have the new field `slot`. Code that makes these records by hand must set the new fields, so the version is a MINOR before 1.0.0.
