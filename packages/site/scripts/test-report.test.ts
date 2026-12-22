import { describe, expect, it } from "vitest";
import { reportText, stateOf, testsOf } from "./test-report.ts";

describe("stateOf", () => {
  it("maps the Vitest status to pass, fail or skip", () => {
    expect(stateOf("passed")).toBe("pass");
    expect(stateOf("failed")).toBe("fail");
    expect(stateOf("pending")).toBe("skip");
    expect(stateOf(undefined)).toBe("skip");
  });
});

describe("testsOf", () => {
  it("lists the tests of each file with the package, the full name and the state", () => {
    const tests = testsOf("dsl", {
      testResults: [
        { assertionResults: [{ status: "passed", fullName: "R-01 holds" }, { status: "failed", title: "plain title" }] },
        { assertionResults: [{ status: "skipped", fullName: "later" }] },
      ],
    });
    expect(tests).toEqual([
      { package: "dsl", name: "R-01 holds", state: "pass" },
      { package: "dsl", name: "plain title", state: "fail" },
      { package: "dsl", name: "later", state: "skip" },
    ]);
  });
  it("gives no test for a report with no result", () => {
    expect(testsOf("dsl", {})).toEqual([]);
    expect(testsOf("dsl", { testResults: [{}] })).toEqual([]);
  });
});

describe("reportText", () => {
  it("writes the time and the tests as JSON", () => {
    const text = reportText([{ package: "p", name: "n", state: "pass" }], new Date("2026-01-02T03:04:05Z"));
    expect(JSON.parse(text)).toEqual({ generatedAt: "2026-01-02T03:04:05.000Z", tests: [{ package: "p", name: "n", state: "pass" }] });
  });
});
