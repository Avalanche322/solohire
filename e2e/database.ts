import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

/** Beside the database of `npm test`, so both can run at once. Migrating creates it. */
function besideTheTests(): string {
  const url = new URL(process.env.TEST_DATABASE_URL ?? "none:");
  // These tests empty their database, so it must never be the real one.
  if (!url.pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must name a database ending in _test.");
  url.pathname = url.pathname.replace(/_test$/, "_e2e_test");
  return url.href;
}

export const E2E_DATABASE_URL = besideTheTests();
