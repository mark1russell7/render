---
"@mark1russell7/render-page": minor
---

The package needs Node.js 22.19 or later, and not 22.12, because its new dependency `@mark1russell7/service` needs that version. The rate limit of the live region uses `throttle` of that package, and the local throttle is gone. When a timer of the browser ends too early, the next text waits for the rest of the gap.
