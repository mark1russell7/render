import { describe, expect, it } from "vitest";
import { CATALOG, copyJson, sampleValue } from "../../test/fixtures.ts";
import { FIXTURE_HOST } from "../../test/modules.ts";
import type { PageValue } from "../format.ts";
import { planPage, type DrawPlan } from "../plan.ts";
import { addPreloadLinks, preloadLinks, type PreloadLink } from "./preload.ts";

/** The plans of a page with two tables, one chart, one missing view and one hidden block. */
const plans = () => {
  const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, unknown>; layout: unknown };
  value.blocks = {
    a: { view: "table.rows" },
    b: { view: "table.rows" },
    c: { view: "chart.time-series" },
    d: { view: "map.places" },
    e: { view: "text.note", props: { body: "" }, showIf: { state: "service" } },
  };
  value.layout = { column: ["a", "b", "c", "d", "e"].map((block) => ({ block })) };
  return planPage(value as unknown as PageValue, { catalog: CATALOG });
};

/** The parts of a document that the function uses: the head, its query and its `append`. */
const fakeDocument = (hrefs: readonly string[]) => {
  const links = hrefs.map((href) => ({ attributes: new Map([["rel", "modulepreload"], ["href", href]]) })) as { attributes: Map<string, string> }[];
  const element = (attributes: Map<string, string>) => ({
    attributes,
    getAttribute: (name: string) => attributes.get(name) ?? null,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
  });
  const document = {
    head: { querySelectorAll: () => links.map((l) => element(l.attributes)), append: (link: { attributes: Map<string, string> }) => void links.push(link) },
    createElement: () => element(new Map()),
  };
  return { document: document as unknown as Document, links: () => links.map((l) => Object.fromEntries(l.attributes)) };
};

describe("the preload links of a page", () => {
  it("gives one link for each module and version, and none for a missing or a hidden block", () => {
    expect(plans().map((p) => p.kind)).toEqual(["draw", "draw", "draw", "missing", "hidden"]);
    expect(preloadLinks(plans())).toEqual([
      { rel: "modulepreload", href: "/shared/table.js?v=1.0.0" },
      { rel: "modulepreload", href: "/shared/chart.js?v=2.0.0" },
    ]);
  });

  it("uses the address of the host, and gives no link for a bad address", () => {
    const [first] = plans() as [DrawPlan];
    expect(preloadLinks([first], FIXTURE_HOST).map((l) => l.href)).toEqual([`${FIXTURE_HOST.base}/table@1.0.0.ts`]);
    expect(preloadLinks([{ ...first, module: { href: "https://evil.example/x.js", export: "mount" } }])).toEqual([]);
  });

  it("adds each link to the head one time, also when the head has it already", () => {
    const { document, links } = fakeDocument(["/shared/table.js?v=1.0.0"]);
    const wanted = preloadLinks(plans());
    addPreloadLinks(document, wanted);
    addPreloadLinks(document, wanted);
    addPreloadLinks(document, [{ rel: "modulepreload", href: "/a.js" }, { rel: "modulepreload", href: "/a.js" }] satisfies PreloadLink[]);
    expect(links()).toEqual([...wanted, { rel: "modulepreload", href: "/a.js" }]);
  });
});
