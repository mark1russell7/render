---
"@mark1russell7/render-page": patch
---

The rate limit of the live region uses `throttle` of `@mark1russell7/service`. The package has no throttle of its own now. When a timer of the browser ends too early, the next text waits for the rest of the gap.
