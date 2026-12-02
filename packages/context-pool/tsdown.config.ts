import { defineConfig } from "tsdown";

// The build of the package for npm: the ES modules and their declarations in build/. The workspace uses the source.
export default defineConfig({
  entry: ["src/index.ts", "src/dom.ts"],
  outDir: "build",
  format: "esm",
  platform: "neutral",
  sourcemap: true,
  publint: true,
  attw: { profile: "esm-only" },
});
