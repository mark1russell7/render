import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { siteBase, starlightOptions } from "./astro.config.ts";

const root = import.meta.dirname;
const options = starlightOptions("/preview");

/** This function gives the slugs of the pages of a sidebar. A link has no page in the repository. */
const slugs = (items: unknown): string[] => {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: unknown) => {
    if (typeof item === "string") return [item];
    return typeof item === "object" && item !== null && "items" in item ? slugs(item.items) : [];
  });
};

/** The pages that scripts/gen-docs.ts makes before each build. They are not in git. */
const GENERATED = ["design/review", "design/decisions"];

describe("siteBase", () => {
  it("takes the path of the workflow, and the name of the repository without one", () => {
    expect(siteBase({ SITE_BASE: "/preview" })).toBe("/preview");
    expect(siteBase({})).toBe("/render");
  });
});

describe("the Astro config", () => {
  it.each([
    ["/preview", "/preview"],
    [undefined, "/render"],
  ])("serves the site at the base path of the environment: %s", async (value, base) => {
    vi.resetModules();
    vi.stubEnv("SITE_BASE", value);
    const { default: config } = await import("./astro.config.ts").finally(() => vi.unstubAllEnvs());
    expect(config).toMatchObject({ site: "https://mark1russell7.github.io", base });
    expect(config.integrations).toHaveLength(2);
  });

  it("puts the base path into each own address of the head", () => {
    const own = (options.head ?? [])
      .flatMap(({ attrs }) => [attrs?.["content"], attrs?.["href"]])
      .filter((value): value is string => typeof value === "string" && /\.(?:png|webmanifest)$/u.test(value));
    expect(own).toHaveLength(4);
    for (const address of own) {
      const { pathname } = new URL(address, "https://mark1russell7.github.io");
      expect(pathname).toMatch(/^\/preview\//u);
      expect(existsSync(join(root, "public", pathname.slice("/preview/".length)))).toBe(true);
    }
  });

  it("names only pages and files that exist", () => {
    const pages = slugs(options.sidebar).filter((slug) => !GENERATED.includes(slug));
    expect(pages.length).toBeGreaterThan(8);
    const files = [
      ...pages.map((slug) => `src/content/docs/${slug}.mdx`),
      ...(options.customCss ?? []).filter((file) => file.startsWith("./")),
      ...Object.values(options.components ?? {}).filter((file) => file !== undefined),
    ];
    expect(files.filter((file) => !existsSync(join(root, file)))).toEqual([]);
  });
});
