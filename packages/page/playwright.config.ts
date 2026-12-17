import { defineConfig, devices } from "@playwright/test";

/** The browser tests of the mount contract and of the fallback run against the production build of the fixture page, on port 5301. */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: process.env["CI"] === undefined ? "list" : [["list"], ["github"]],
  use: { baseURL: "http://127.0.0.1:5301/" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Firefox and WebKit start slowly when many workers start them at once, thus their first test can take longer
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, timeout: 60_000 },
    { name: "webkit", use: { ...devices["Desktop Safari"] }, timeout: 60_000 },
  ],
  webServer: {
    command: "pnpm exec vite build && pnpm exec vite preview --port 5301 --strictPort --host 127.0.0.1",
    url: "http://127.0.0.1:5301/",
    reuseExistingServer: process.env["CI"] === undefined,
    timeout: 120_000,
  },
});
