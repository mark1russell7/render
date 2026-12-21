---
"@mark1russell7/render-page": patch
"@mark1russell7/render-node": patch
"@mark1russell7/render-dsl": patch
---

A page document loads faster.

- `@mark1russell7/render-page/start` has `startPage`. It starts the first read of each binding while the runtime loads, and then it mounts the page as `mountPage` does.
- `@mark1russell7/render-node/plain` has `plainStore`: the node store for literals, references and records, with no evaluator. The page state uses it.
- `mountPage` checks the page one time, and not two times.
- A bundler can drop the evaluator from a page that uses only the builders of `@mark1russell7/render-dsl`.

PATCH: new entries only, before 1.0.0.
