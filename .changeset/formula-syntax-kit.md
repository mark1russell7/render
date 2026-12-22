---
"@mark1russell7/render-dsl": minor
---

The formula language is a profile of the syntax kit of coeval. The new export `FORMULA_SYNTAX` is the profile, and a failure of `parseExpr` has the new field `issues` with each fault of the text.

`formatExpr` writes a space after each comma of a list, for example `[1, "x"]`. `parseExpr` gives other messages, and it refuses a form with the wrong arguments, for example `if(x)`. The text has a limit of 512 levels, and not 1000.

MINOR: before 1.0.0, a change of behavior is a MINOR.
