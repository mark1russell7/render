import { defineConfig, devices } from "@playwright/test";

/** The file of the load budget. */
const LOAD = /load\.spec\.ts$/u;

/**
 * The browser tests of the runtime run against the production build of the fixture pages, on port 5301. The project
 * `load` measures the load budget after the other projects, so no other test shares the computer.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: process.env["CI"] === undefined ? "list" : [["list"], ["github"]],
  use: { baseURL: "http://127.0.0.1:5301/" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: LOAD },
    // Firefox and WebKit start slowly when many workers start them at once, thus their first test can take longer
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, timeout: 60_000, testIgnore: LOAD },
    { name: "webkit", use: { ...devices["Desktop Safari"] }, timeout: 60_000, testIgnore: LOAD },
    { name: "load", use: { ...devices["Desktop Chrome"] }, testMatch: LOAD, dependencies: ["chromium", "firefox", "webkit"], timeout: 120_000 },
  ],
  webServer: {
    command: "pnpm exec vite build && pnpm exec vite build --config vite.load.config.ts --mode document && pnpm exec vite build --config vite.load.config.ts --mode code && pnpm exec vite preview --port 5301 --strictPort --host 127.0.0.1",
    url: "http://127.0.0.1:5301/",
    reuseExistingServer: process.env["CI"] === undefined,
    timeout: 120_000,
  },
});
