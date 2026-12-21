import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve("src"), "server-only": path.resolve("tests/empty.ts") } },
  // The database tests share one database, so files run one after another.
  test: { include: ["tests/**/*.test.ts"], globalSetup: "tests/global-setup.ts", setupFiles: "tests/setup.ts", fileParallelism: false },
});
