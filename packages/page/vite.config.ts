import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const file = (path: string): string => fileURLToPath(new URL(`./e2e/${path}`, import.meta.url));

/** The build of the fixture page of the browser tests. Each module of a component is a file of its own in `/shared/`. */
export default defineConfig({
  root: file("."),
  build: {
    outDir: file("dist"),
    emptyOutDir: true,
    rolldownOptions: {
      input: { page: file("index.html"), "shared/gauge": file("modules/gauge.ts"), "shared/leaky": file("modules/leaky.ts") },
      // A page imports the modules at run time, so each module keeps its exports.
      preserveEntrySignatures: "strict",
      output: { entryFileNames: (chunk) => (chunk.name.startsWith("shared/") ? "[name].js" : "assets/[name]-[hash].js") },
    },
  },
});
