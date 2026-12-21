import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type Rolldown } from "vite";
import { SERVICE_CATALOG, SERVICE_PAGE } from "./e2e/service-page.ts";
import { planPage } from "./src/index.ts";
import { preloadLinks } from "./src/runtime/preload.ts";

/** This function gives the files that a chunk imports at run time, each with the files that it needs. */
const lazyFiles = (chunk: Rolldown.OutputChunk, bundle: Rolldown.OutputBundle): string[] => {
  const out = new Set<string>();
  const add = (name: string): void => {
    const found = bundle[name];
    if (found?.type !== "chunk" || out.has(name) || name === chunk.fileName || chunk.imports.includes(name)) return;
    out.add(name);
    found.imports.forEach(add);
  };
  chunk.dynamicImports.forEach(add);
  return [...out];
};

const file = (path: string): string => fileURLToPath(new URL(`./e2e/${path}`, import.meta.url));

/**
 * The modules of the components for the two pages of the load test. The page of a document has the preload links of its
 * plans in the head of its HTML. It also has the preload link of the runtime that `startPage` imports. A server that has
 * the page puts them there. The page of code imports the same files of `/shared/`, and it has their preload links too. Thus
 * the two pages load the same components.
 */
const sharedModules: Plugin = {
  name: "shared-modules",
  enforce: "pre",
  resolveId(source, importer) {
    const name = /^\.\/modules\/(\w+)\.ts$/u.exec(source)?.[1];
    return name !== undefined && importer?.endsWith("/e2e/code.ts") === true ? { id: `/shared/${name}.js`, external: "absolute" } : null;
  },
  transformIndexHtml: {
    order: "post",
    handler(_html, { path, chunk, bundle }) {
      const links = preloadLinks(planPage(SERVICE_PAGE, { catalog: SERVICE_CATALOG }), path.endsWith("/code.html") ? { address: ({ href }) => href } : {});
      if (!/\/(?:code|document)\.html$/u.test(path)) return [];
      const lazy = chunk === undefined || bundle === undefined ? [] : lazyFiles(chunk, bundle).map((name) => ({ rel: "modulepreload", href: `/${name}`, crossorigin: true }));
      return [...lazy, ...links.map(({ rel, href }) => ({ rel, href }))].map((attrs) => ({ tag: "link", attrs, injectTo: "head" as const }));
    },
  },
};

/**
 * The build of one page of the load test, after the build of `vite.config.ts` and into the same folder. The mode is the
 * name of the page: `document` or `code`. Each page has a build of its own, because the bundler splits a shared part of
 * two pages into more files. Thus the files and the load time of one page do not depend on the other pages.
 */
export default defineConfig(({ mode }) => {
  if (mode !== "document" && mode !== "code") throw new Error(`expected the mode document or code, found ${mode}`);
  return {
    root: file("."),
    plugins: [sharedModules],
    build: {
      outDir: file("dist"),
      emptyOutDir: false,
      rolldownOptions: { input: { [mode]: file(`${mode}.html`) } },
    },
  };
});
