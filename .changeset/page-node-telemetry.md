---
"@mark1russell7/render-page": patch
---

The telemetry of one block of a page.

- Each span and each log record of a block has the id of its node in the attribute `page.node.id`. A component gets a tracer, a meter and a logger that are bound to its node.
- The new entry `/inspect` has `nodeSignals`, the store of the last records of each node. `nodeRing` adds the action Telemetry to an action ring on each block. The action opens a panel with the context and the records of that block only.
- A mounted page has `value`, `plan(block)` and `nodeId(block)`. The mount input has `node`.
- The package uses `@mark1russell7/otel-ts` 0.19.
