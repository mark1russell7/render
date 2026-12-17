import { describe, expect, it } from "vitest";
import { moduleRef } from "../../test/modules.ts";
import { moduleAddress } from "./address.ts";

describe("the address of a module", () => {
  it("puts the version in the query, after the base of the host", () => {
    const plan = moduleRef("chart", "2.0.0", "mountChart");
    expect(moduleAddress(plan)).toMatchObject({ tag: "ok", value: "/shared/chart.js?v=2.0.0" });
    expect(moduleAddress(plan, { base: "https://host.example/app" })).toMatchObject({ value: "https://host.example/app/shared/chart.js?v=2.0.0" });
    expect(moduleAddress(moduleRef("chart", "2.0.0+a&b", "mountChart"))).toMatchObject({ value: "/shared/chart.js?v=2.0.0%2Ba%26b" });
  });

  it("uses the address of the host, and gives a problem when the host does not serve the version", () => {
    const options = { base: "/app", address: (module: { readonly href: string }, version: string) => (version === "2.0.0" ? `${module.href}?sha=1` : undefined) };
    expect(moduleAddress(moduleRef("chart", "2.0.0", "mountChart"), options)).toMatchObject({ tag: "ok", value: "/app/shared/chart.js?sha=1" });
    expect(moduleAddress(moduleRef("chart", "9.0.0", "mountChart"), options)).toEqual({
      tag: "err",
      error: { kind: "version", words: "the host serves no version 9.0.0 of the module /shared/chart.js" },
    });
  });

  it("gives a problem for a plan with no version", () => {
    expect(moduleAddress(moduleRef("chart", "", "mountChart"))).toMatchObject({ tag: "err", error: { kind: "version" } });
    expect(moduleAddress({ module: { href: "/shared/chart.js", export: "mountChart" } } as never)).toMatchObject({ tag: "err", error: { kind: "version" } });
  });

  it.each([
    "https://evil.example/shared/x.js",
    "//evil.example/shared/x.js",
    "/shared/../upload/x.js",
    "/shared/%2e%2e/upload/x.js",
    "/shared/..%2fupload/x.js",
    "/shared/..\\upload\\x.js",
    "/shared/x.js?next=1",
    "/shared/x.js#part",
    "/shared/x.js ",
    "/upload/x.js",
    "data:text/javascript,1",
    "",
    undefined,
  ])("refuses the path %s", (href) => {
    expect(moduleAddress({ module: { href: href as string, export: "mount" }, version: "1.0.0" })).toMatchObject({ tag: "err", error: { kind: "address" } });
  });
});
