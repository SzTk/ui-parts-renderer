// Browser checks of the built package, in the test page under harness/.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // One page server and one attacker are shared.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3300", locale: "ja-JP" },
  projects: (["chromium", "firefox", "webkit"] as const).map((browserName) => ({
    name: browserName,
    use: { browserName },
  })),
  webServer: {
    command: "npm run compile && npx --no-install vite build harness && node e2e/server.mjs",
    url: "http://127.0.0.1:3300/",
    timeout: 120_000,
  },
});
