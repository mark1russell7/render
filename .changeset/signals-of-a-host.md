---
"@mark1russell7/render-node": patch
---

The new entries `/signals/angular` and `/signals/preact` have one signal interface: `signal`, `computed`, `effect`, `ownedEffect`, `untracked`, `isSignal` and `bindEffectRoot`. Code with no framework runs in the one reactive graph of its host, and the build of the host selects the entry. `@angular/core` and `@preact/signals-core` are optional peer dependencies. PATCH: two new entries before 1.0.0.
