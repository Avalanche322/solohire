import { defineConfig } from "@playwright/test";

import { E2E_DATABASE_URL } from "./e2e/database";

// Whole-app tests in Google Chrome, on desktop sizes only. They run the built app with a
// database of their own, an invented Claude and no way out to the job sites.

const PORT = 3001;

export default defineConfig({
  testDir: "e2e",
  // The tests share one app and one database, so they run one after another.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, channel: "chrome", viewport: { width: 1280, height: 900 }, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: {
    command: `npx prisma migrate deploy && node --import ./e2e/fake-claude.mjs node_modules/next/dist/bin/next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/settings`,
    reuseExistingServer: false,
    // The real token and keys never reach the app under test.
    env: { DATABASE_URL: E2E_DATABASE_URL, CLAUDE_CODE_OAUTH_TOKEN: "test-token", APIFY_TOKEN: "", THEIRSTACK_API_KEY: "" },
  },
});
