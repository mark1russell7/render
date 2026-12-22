# Roadmap

This file is the plan of render. The Status page of the site reads it.

| ID | Item | Status | Summary |
| --- | --- | --- | --- |
| C1 | The conventions check in CI | in progress | CI starts `pnpm check:conventions`, the rules of `@mark1russell7/conventions`. The packages have no console call. A new call fails at once, and each call fails from 2027-01-20. |
| C2 | Typed scripts | done | The scripts of `scripts/` and `packages/site/scripts/` and the Astro config are TypeScript, with a typecheck and a test. The exception of the rule `typed-scripts` is gone. The Pages workflow starts `indexnow.ts` instead of `indexnow.mjs`. |
| C3 | The content config in the typecheck | done | `packages/site/src/content.config.ts` imports `astro:content`, which `astro sync` makes. The site typecheck starts `astro sync` first and then checks the file. The exception of the rule `typed-files` is gone. |
| P1 | The page document | in progress | The package `@mark1russell7/render-page` has the format `page/1`, its check, its typed changes, the rule of actions and the draw plan. Its first publish on npm waits for the setup of the new package on npm. |
| P2 | Snapshots of page versions | later | The entry `/versions` of coeval keeps a snapshot after each k versions. Then a read of version n replays only the changes after the last snapshot. The package keeps only the change algebra, and its tests hold the law of the snapshot. |
| P3 | The page runtime | in progress | The entry `/runtime` loads the module of each block one time and gives the preload links. It mounts each component in a shadow root by the mount contract, and a theme change is one update. A block that fails shows the reason and the table view of its data. The state of a page is in the node store, and an action runs a read procedure or a set. The function `mountPage` joins these parts, and browser tests hold its accessibility. CI compares its load time with a hand-written page of the same blocks. The ratio is 1.07, and the limit is 1.2. The entry `/start` reads the data while the runtime loads. The adapter `mountPlan` draws a component of a catalog as a block. The entry `/inspect` shows the context and the last records of one block, from the action ring of that block. The mutation workflow and the speed gate of the loader run in CI. |
