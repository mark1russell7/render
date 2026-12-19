import { describe, expect, it } from "vitest";
import { BLOCKS, loadPage, MODULES, pagePlans } from "./loader-page.ts";

describe("the page of the speed gate of the loader", () => {
  it("has 200 blocks over 20 modules", () => {
    const plans = pagePlans();
    expect(plans).toHaveLength(BLOCKS);
    expect(new Set(plans.map((p) => p.module.href)).size).toBe(MODULES);
  });

  it("imports each module one time and mounts each block", async () => {
    const load = await loadPage({ importMs: 0 });
    expect({ imports: load.imports, mounts: load.mounts }).toEqual({ imports: MODULES, mounts: BLOCKS });
    expect(load.ms).toBeGreaterThan(0);
  });

  it("imports again for each block with the fault of the gate", async () => {
    const load = await loadPage({ importMs: 0, keep: false });
    expect({ imports: load.imports, mounts: load.mounts }).toEqual({ imports: BLOCKS, mounts: BLOCKS });
  });
});
