---
"@mark1russell7/render-page": patch
---

Fixes of the tabs and the live region of a page.

- An arrow key, Home or End with Alt, Control or Meta stays with the browser. Before, Alt+ArrowLeft selected a tab and stopped the step back of the browser.
- On a page from right to left, the arrow keys of a tab list go the other way. `tabKeyTarget` has the new optional parameter `rtl`.
- The new option `tabListName` of `pageLayout` gives a tab list its name.
- A layout in a detached container gets its style when it comes into the document or into a shadow root.
- The new optional `priority` of `announce` gives the words of an error. A routine word does not replace them.
- The unit of the metric `page.live.words` is `{announcement}`, because it counts announcements and not words.
- The new metric `page.layout.tab.changes` counts the changes of a tab by their cause.
- The examples of the README type-check.
