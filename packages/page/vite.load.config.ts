import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { SERVICE_CATALOG, SERVICE_PAGE } from "./e2e/service-page.ts";
import { planPage } from "./src/index.ts";
import { preloadLinks } from "./src/runtime/preload.ts";

const file = (path: string): string => fileURLToPath(new URL(`./e2e/${path}`, import.meta.url));

/**
 * The modules of the components for the two pages of the load test. The page of a document has the preload links of its
 * plans in the head of its HTML. A server that has the page puts them there. The page of code imports the same files
 * of `/shared/`, and it has their preload links too. Thus the two pages load the same components.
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
    handler(_html, { path }) {
      const links = preloadLinks(planPage(SERVICE_PAGE, { catalog: SERVICE_CATALOG }), path.endsWith("/code.html") ? { address: ({ href }) => href } : {});
      return /\/(?:code|document)\.html$/u.test(path) ? links.map(({ rel, href }) => ({ tag: "link", attrs: { rel, href }, injectTo: "head" as const })) : [];
    },
  },
};

/**
 * The build of the two pages of the load test, after the build of `vite.config.ts` and into the same folder. It is a
 * build of its own, because the bundler splits a shared part of two pages into more files. Thus the files of the other
 * fixture pages, and the load time of the page of ten blocks, do not depend on these two pages.
 */
export default defineConfig({
  root: file("."),
  plugins: [sharedModules],
  build: {
    outDir: file("dist"),
    emptyOutDir: false,
    rolldownOptions: { input: { document: file("document.html"), code: file("code.html") } },
  },
});
