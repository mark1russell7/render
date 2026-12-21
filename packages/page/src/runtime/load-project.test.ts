import { describe, expect, it } from "vitest";
import config from "../../playwright.config.ts";

describe("the project of the load budgets", () => {
  it("runs its tests one at a time, after each other project, so that no test shares the computer with a load", () => {
    const projects = config.projects ?? [];
    const load = projects.find((project) => project.name === "load");
    // The other projects run the tests of a file at the same time. Without its own limit, this project does it too.
    expect(config.fullyParallel).toBe(true);
    expect(load?.workers).toBe(1);
    expect(load?.dependencies).toEqual(projects.filter((project) => project !== load).map((project) => project.name));
  });
});
