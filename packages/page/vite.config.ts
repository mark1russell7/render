import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const file = (path: string): string => fileURLToPath(new URL(`./e2e/${path}`, import.meta.url));
const charts = fileURLToPath(new URL("./test/charts.ts", import.meta.url));

/**
 * The build of the fixture page of the browser tests. Each module of a component is a file of its own in `/shared/`. The
 * module of the two catalog charts is the same file as in the unit tests.
 */
export default defineConfig({
  root: file("."),
  // A path with no file gets the answer 404, and not the page.
  appType: "mpa",
  build: {
    outDir: file("dist"),
    emptyOutDir: true,
    rolldownOptions: {
      input: { page: file("index.html"), layout: file("layout.html"), inspect: file("inspect.html"), "shared/charts": charts, ...Object.fromEntries(["gauge", "leaky", "faulty", "table", "counter", "unlabeled"].map((name) => [`shared/${name}`, file(`modules/${name}.ts`)])) },
      // A page imports the modules at run time, so each module keeps its exports.
      preserveEntrySignatures: "strict",
      output: { entryFileNames: (chunk) => (chunk.name.startsWith("shared/") ? "[name].js" : "assets/[name]-[hash].js") },
    },
  },
});
