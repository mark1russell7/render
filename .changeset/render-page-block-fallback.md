---
"@mark1russell7/render-page": minor
---

A block that fails shows a fallback and leaves no empty space. The fallback names the missing part with the reason. With the new option `table` of `blockMounter`, it also shows the data of the block in the table view of the catalog. The error goes to `onProblem` as one error record, and nothing goes on the console.

A component whose update threw stops, and the next plan mounts it again. Before this change, the runtime removed a block whose mount failed, and it kept a component whose update threw. So the version is a MINOR before 1.0.0.
