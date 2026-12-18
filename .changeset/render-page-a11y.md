---
"@mark1russell7/render-page": minor
---

The entry `/runtime` has the accessibility parts of a page.

- `pageLayout` draws the rows, the columns and the tabs of a layout, with a slot for each block. The tabs have the roles of a tab list. The arrow keys, Home and End move between the tabs. The order of the nodes is the order of the layout, so the reading order stays correct when a row becomes a column.
- `liveRegion` adds the polite live region of a page. It has a rate limit: one text in each gap, and only the newest words of a gap. The new function `announce` of `MountInput` gives words to it, through the new option `live` of `blockMounter`. The metric `page.live.words` counts the words by their end.
- The theme has the new field `motion`. `readTheme` reads the reduced motion setting, and the theme sheet stops each CSS animation and transition of a block under that setting.

`MountInput` has the new field `announce`. Code that makes a `MountInput` by hand must set it, so the version is a MINOR before 1.0.0.
