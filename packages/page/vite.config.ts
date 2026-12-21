import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { SERVICE_CATALOG, SERVICE_PAGE } from "./e2e/service-page.ts";
import { planPage } from "./src/index.ts";
import { preloadLinks } from "./src/runtime/preload.ts";

const file = (path: string): string => fileURLToPath(new URL(`./e2e/${path}`, import.meta.url));

/**
 * The modules of the components for the two pages of the load test. The page of a document gets the preload links of its
 * plans in the head of its HTML, as a server that has the page puts them there. The page of code imports the same files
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

/** The build of the fixture pages of the browser tests. Each module of a component is a file of its own in `/shared/`. */
export default defineConfig({
  root: file("."),
  // A path with no file gets the answer 404, and not the page.
  appType: "mpa",
  plugins: [sharedModules],
  build: {
    outDir: file("dist"),
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        page: file("index.html"),
        layout: file("layout.html"),
        document: file("document.html"),
        code: file("code.html"),
        ...Object.fromEntries(["gauge", "leaky", "faulty", "table", "counter", "unlabeled"].map((name) => [`shared/${name}`, file(`modules/${name}.ts`)])),
      },
      // A page imports the modules at run time, so each module keeps its exports.
      preserveEntrySignatures: "strict",
      output: { entryFileNames: (chunk) => (chunk.name.startsWith("shared/") ? "[name].js" : "assets/[name]-[hash].js") },
    },
  },
});
