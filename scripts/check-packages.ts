// The package check. This script builds and packs each published package, checks each tarball with publint and
// attw, installs the tarballs in an empty project, runs a program against them, and type-checks a TypeScript file
// against their declarations. CI starts it, and the release starts it before it publishes.
import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isMain } from "./is-main.ts";
import { PUBLISHED_PACKAGES } from "./packages.ts";

/** This function makes one command line with quoted arguments: pnpm and npm are scripts on Windows, thus they need a shell. */
export const commandLine = (cmd: string, args: readonly string[]): string =>
  [cmd, ...args.map((a) => JSON.stringify(a))].join(" ");

/** This function returns the arguments of attw for a package. The styles file of the viewer has no types. */
export const attwArguments = (name: string, tarball: string): string[] => [
  tarball,
  "--profile",
  "esm-only",
  ...(name === "viewer" ? ["--exclude-entrypoints", "./styles.css"] : []),
];

const run = (cmd: string, args: readonly string[], cwd: string): void => {
  execSync(commandLine(cmd, args), { cwd, stdio: "inherit" });
};

/** This function builds, packs and checks each published package. It needs the network for the install of the tarballs. */
async function checkPackages(root: string): Promise<void> {
  const work = mkdtempSync(join(tmpdir(), "render-pack-"));
  try {
    run("pnpm", ["build"], root);
    const tarballs = PUBLISHED_PACKAGES.map((p) => {
      const out = join(work, p);
      mkdirSync(out);
      run("pnpm", ["pack", "--pack-destination", out], join(root, "packages", p));
      const file = readdirSync(out).find((f) => f.endsWith(".tgz"));
      if (file === undefined) throw new Error(`no tarball for ${p}`);
      const tgz = join(out, file);
      run("pnpm", ["exec", "publint", "run", tgz, "--strict"], root);
      run("pnpm", ["exec", "attw", ...attwArguments(p, tgz)], root);
      return tgz;
    });

    // An empty project that installs the tarballs, as a person installs the packages from npm
    const app = join(work, "app");
    mkdirSync(app);
    writeFileSync(join(app, "package.json"), JSON.stringify({ name: "render-smoke", private: true, type: "module" }));
    run("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error", "react@19", "@types/react@19", "@preact/signals-core@1", ...tarballs], app);

    // The program of the README, and one import of each package
    writeFileSync(
      join(app, "smoke.mjs"),
      `import { app, lit, ref, parseExpr, formatExpr, isExpr } from "@mark1russell7/render-dsl";
  import { addNode, nodeStore, readValue, setValue } from "@mark1russell7/render-node";
  import { plainStore } from "@mark1russell7/render-node/plain";
  import { computed, signal } from "@mark1russell7/render-node/signals/preact";
  import { standardOps, standardClasses, splayKit, hydrate, dehydrate, defaultClassFor } from "@mark1russell7/render-splay";
  import { biblo, registerClasses, classNodeOps } from "@mark1russell7/render-biblo";
  import { some } from "@mark1russell7/render-optional";
  import { registry, subscribe, setRoot } from "@mark1russell7/render-seat";
  import { ViewerSession } from "@mark1russell7/render-viewer";
  import { closedPool, openPool, pushGroup, levelItems, parseSettings } from "@mark1russell7/render-context-pool";
  import { focusAfter } from "@mark1russell7/render-context-pool/dom";
  import { emptyValue, readPage, writeProblems } from "@mark1russell7/render-page";
  import { blockMounter, moduleLoader, preloadLinks, THEME_TOKENS } from "@mark1russell7/render-page/runtime";
  import { startPage } from "@mark1russell7/render-page/start";
  import { nodeSignals, TELEMETRY_ACTION } from "@mark1russell7/render-page/inspect";

  const store = nodeStore({ ops: standardOps });
  addNode(store, lit(2), "w");
  addNode(store, lit(4), "h");
  addNode(store, app("*", ref("w"), ref("h")), "area");
  setValue(store, "w", 3);
  const area = readValue(store, "area");
  if (JSON.stringify(area) !== JSON.stringify(some(12))) throw new Error("area gave " + JSON.stringify(area));
  const parsed = parseExpr("max(2, 3) * 4");
  if (!parsed.ok || formatExpr(parsed.expr) !== "max(2, 3) * 4") throw new Error("the formula round trip failed");
  // A document from JSON text, as from storage: the kernel of coeval from npm evaluates and checks it
  const stored = JSON.parse(JSON.stringify(app("*", ref("w"), ref("h"))));
  addNode(store, stored, "area2");
  if (JSON.stringify(readValue(store, "area2")) !== JSON.stringify(some(12))) throw new Error("the document gave " + JSON.stringify(readValue(store, "area2")));
  if (!isExpr(stored) || formatExpr(stored) !== "w * h") throw new Error("the document round trip failed");

  const plain = plainStore();
  addNode(plain, lit(3), "n");
  addNode(plain, ref("n"), "copy");
  if (JSON.stringify(readValue(plain, "copy")) !== JSON.stringify(some(3))) throw new Error("the plain store gave " + JSON.stringify(readValue(plain, "copy")));

  const side = signal(2);
  const square = computed(() => side() * side());
  side.set(3);
  if (square() !== 9) throw new Error("the signals gave " + String(square()));

  const b = biblo();
  const classes = nodeStore({ nodeOps: classNodeOps(b), ops: standardOps });
  registerClasses(b, standardClasses);
  const value = { name: "render", tags: ["a", "b"] };
  const inst = hydrate(splayKit(defaultClassFor, standardOps), b, classes, value);
  if (JSON.stringify(dehydrate(b, classes, inst.id)) !== JSON.stringify(value)) throw new Error("the round trip of hydrate failed");

  const reg = registry({ a: 1 });
  let seen = 0;
  subscribe(reg, ["a"], () => { seen++; });
  setRoot(reg, { a: 2 });
  if (seen !== 1) throw new Error("seat failed");
  const session = new ViewerSession();
  if (session.dropClass("Text") === undefined) throw new Error("the viewer session failed");
  const tree = [{ id: "g", label: "G", children: [{ id: "a", label: "A" }] }];
  const pool = pushGroup(openPool(closedPool, "n"), tree, "g");
  if (levelItems(tree, pool).map((i) => i.key).join() !== "back,a") throw new Error("the context pool failed");
  if (parseSettings({ style: "bar" }).tag !== "ok" || focusAfter(0, 2, "ArrowRight") !== 1) throw new Error("the context pool settings or the dom entry failed");
  const page = { format: "page/1", id: "p", version: 1, updated: "2026-01-01T00:00:00Z", workspace: "w", type: "page", value: emptyValue() };
  if (readPage(page).tag !== "ok") throw new Error("the page check failed");
  const guest = { ...page, value: { ...emptyValue(), blocks: { b: { view: "x" } }, layout: { block: "b" }, actions: [{ id: "a", label: "A", on: { block: "b", event: "click" }, command: { call: { type: "pages.save", value: {} } } }] } };
  const facts = { catalog: [], procedures: (name) => (name === "pages.save" ? { effect: "write", page: true } : undefined) };
  if (!writeProblems(guest, facts).some((p) => p.pointer === "/value/actions/0/command/call/type")) throw new Error("the read rule of the page failed");
  const draw = { kind: "draw", block: "b", slot: [], view: "x", major: 1, version: "1.0.0", module: { href: "/shared/x.js", export: "mount" }, props: {} };
  if (preloadLinks([draw, draw]).map((l) => l.href).join() !== "/shared/x.js?v=1.0.0") throw new Error("the preload links of the page failed");
  if (typeof blockMounter !== "function" || new Set(THEME_TOKENS).size !== 16) throw new Error("the mount of the page failed");
  const loaded = await moduleLoader({ load: async () => ({ mount: () => 1 }) }).load(draw);
  if (loaded.tag !== "ok" || loaded.value.mount() !== 1) throw new Error("the loader of the page failed");
  // The import of the platform: the address has no file, so the result is a typed problem
  const absent = await moduleLoader({ base: "file:///no-such-folder" }).load(draw);
  if (absent.tag !== "err" || absent.error.kind !== "import") throw new Error("a module that does not exist gave no problem");
  // The fast start: a runtime that does not load is a typed problem
  const startFailed = await startPage({}, page.value, { catalog: [], procedures: () => undefined, call: async () => 1, table: "t", loadRuntime: () => Promise.reject(new Error("no file")) });
  if (startFailed.tag !== "err" || startFailed.error.kind !== "runtime") throw new Error("the start of a page with no runtime gave no problem");
  if (TELEMETRY_ACTION.label !== "Telemetry" || nodeSignals().of("page/b").spans.length !== 0) throw new Error("the inspect entry of the page failed");
  console.info("package check: the tarballs install, import and run");
  `,
    );
    run("node", ["smoke.mjs"], app);

    // A consumer in TypeScript with the strict options and the resolution of Node
    writeFileSync(
      join(app, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { target: "es2023", module: "nodenext", moduleResolution: "nodenext", strict: true, noEmit: true, skipLibCheck: false, types: [], jsx: "react-jsx" },
        files: ["consumer.ts"],
      }),
    );
    writeFileSync(
      join(app, "consumer.ts"),
      `import type { Optional } from "@mark1russell7/render-optional";
  import { app, lit, ref, type Expr, type Ops } from "@mark1russell7/render-dsl";
  import { addNode, nodeStore, readValue, type NodeStore } from "@mark1russell7/render-node";
  import { standardOps } from "@mark1russell7/render-splay";
  import type { Biblo } from "@mark1russell7/render-biblo";
  import type { SeatRegistry } from "@mark1russell7/render-seat";
  import { App, ViewerSession, type SavedSession } from "@mark1russell7/render-viewer";
  import { faceView, type ContextAction, type PoolState } from "@mark1russell7/render-context-pool";
  import type { MountOptions } from "@mark1russell7/render-context-pool/dom";
  import { pageAlgebra, type PageChange, type StoredPage } from "@mark1russell7/render-page";
  import type { BlockMounter, LoadProblem, ModuleLoader, Mount } from "@mark1russell7/render-page/runtime";
  import type { NodeInspection, NodeRing } from "@mark1russell7/render-page/inspect";

  const ops: Ops = { ...standardOps, double: (x: number) => x * 2 };
  const store: NodeStore = nodeStore({ ops });
  addNode(store, app("double", lit(21)), "x");
  const doc: Expr = app("double", ref("x"));
  addNode(store, doc, "y");
  const x: Optional<unknown> = readValue(store, "x");
  const saved: SavedSession = new ViewerSession().save();
  const actions: readonly ContextAction[] = [{ id: "copy", label: "Copy" }];
  const pool: PoolState<string> = { open: true, target: "n", path: [] };
  export const all: readonly unknown[] = [x, saved, ref("x"), App, null as Biblo | null, null as SeatRegistry | null, faceView(actions, pool), null as MountOptions | null, pageAlgebra, null as StoredPage | null, null as ModuleLoader | null, null as LoadProblem | null, null as BlockMounter | null, null as Mount | null, null as NodeInspection | null, null as NodeRing | null, [{ op: "title.set", title: "T" }] satisfies PageChange[]];
  `,
    );
    run("pnpm", ["exec", "tsc", "-p", join(app, "tsconfig.json")], root);
    console.info("package check: the declarations type-check in a strict consumer");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) await checkPackages(resolve(import.meta.dirname, ".."));
