// `npm run test:live -- golang`: reads each source once and shows what came back. Saves nothing.
// LinkedIn and Indeed charge for every posting, so they are read only with `--paid`, for the last day.
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  const { SOURCES } = await import("../src/sources");
  const { KEY_NAMES, PAID } = await import("../src/sources/labels");
  const keyword = process.argv.slice(2).find((word) => !word.startsWith("--")) ?? "golang";
  const paid = process.argv.includes("--paid");
  for (const source of Object.values(SOURCES)) {
    const id = source.id as keyof typeof SOURCES;
    if (PAID.includes(id) && (!paid || !process.env[KEY_NAMES[id]!])) {
      console.log(`\n${id}: skipped, needs --paid and ${KEY_NAMES[id]}`);
      continue;
    }
    const started = Date.now();
    try {
      const { postings, warnings } = await source.search({ keyword, experience: [], remoteOnly: false, country: "pl", ...(PAID.includes(id) && { titles: [keyword], maxAgeHours: 24 }) }, { since: null, known: async () => new Set() });
      const share = (test: (posting: (typeof postings)[number]) => unknown) => `${postings.filter(test).length}/${postings.length}`;
      console.log(`\n${source.id}: ${postings.length} postings in ${((Date.now() - started) / 1000).toFixed(1)} s`);
      console.log(`  company ${share((p) => p.company)}, city ${share((p) => p.cities.length)}, remote ${share((p) => p.remote)}, salary ${share((p) => p.salary)}, full text ${share((p) => p.complete)}`);
      for (const posting of postings.slice(0, 4)) console.log(`  - ${posting.title} | ${posting.company || "?"} | ${posting.place || "?"} | ${posting.remote} | ${JSON.stringify(posting.salary)} | ${posting.postedAt?.toISOString().slice(0, 10)}`);
      for (const warning of warnings) console.log(`  ! ${warning}`);
    } catch (error) {
      console.log(`\n${source.id}: FAILED: ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    }
  }
}

void main();
