---
"@mark1russell7/render-page": patch
---

The runtime takes the color scheme from the page and not from the setting of the system. `readTheme` reads `color-scheme` of the page. When that property does not name one scheme, the scheme is dark when `--bg` is darker than `--ink`. Before, a page with only light colors got the scheme `dark` on a system with a dark setting.
