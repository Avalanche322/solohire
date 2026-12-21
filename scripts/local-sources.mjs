// Puts empty files in src/sources/local/ for a site read only on this computer, so the app
// builds without one. Files that are there already are left as they are.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const folder = new URL("../src/sources/local/", import.meta.url);
mkdirSync(folder, { recursive: true });
const files = {
  "labels.ts": 'import type { LocalSite } from "../local-site";\n\nexport const LOCAL: LocalSite | null = null;\n',
  "index.ts": 'import type { JobSource } from "../types";\n\nexport const localSource: JobSource | null = null;\n',
};
for (const [name, text] of Object.entries(files)) if (!existsSync(new URL(name, folder))) writeFileSync(new URL(name, folder), text);
