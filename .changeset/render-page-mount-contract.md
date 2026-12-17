---
"@mark1russell7/render-page": minor
---

The entry `/runtime` mounts the blocks of a page. `blockMounter` gives each module its own shadow root by the mount contract: the types `Mount`, `MountInput` and `Mounted`. A theme change is one update of each block, with no new mount. `readTheme` reads the theme from the tokens of a page, and `THEME_TOKENS` has their names. Each mount and each update has a span and a metric, and each problem has an error record.
