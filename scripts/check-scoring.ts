// `npm run check:scoring -- [haiku|sonnet|opus]`: scores three collected postings against
// an invented profile and saves nothing. It uses a little of the Claude plan's limit.
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  const { modelSchema } = await import("../src/ai/models");
  const { matchProfile, readRequirements } = await import("../src/ai/score");
  const { providerFor } = await import("../src/ai/settings");
  const { db } = await import("../src/db/client");
  const { judgedFor, profileLines, scoreOf, summaryOf, wishLines } = await import("../src/domain/fit");
  const { profileSchema } = await import("../src/domain/profile");
  const { BOARDS } = await import("../src/sources/labels");

  const model = modelSchema.parse(process.argv[2] ?? "sonnet");
  const ai = providerFor(model);
  const profile = profileSchema.parse({
    headline: "Senior Backend Engineer", location: "Wroclaw, Poland", summary: "Backend engineer building payment systems.",
    experience: [
      { role: "Senior Go Developer", company: "Example Pay", start: "March 2022", end: "Present", bullets: ["Cut settlement time from 40 to 6 minutes for 1.2 million daily payments", "Led a team of 4 engineers"] },
      { role: "Backend Developer", company: "Sample Soft", start: "2019", end: "2022", bullets: ["Built a PostgreSQL reporting service used by 30 clients"] },
    ],
    skills: ["Go", "PostgreSQL", "Kafka", "Docker"], languages: [{ name: "English", level: "C1" }, { name: "Polish", level: "B1" }],
    wishes: { levels: ["SENIOR"], modes: ["remote", "hybrid"], places: ["Wroclaw", "Poland"] },
  });
  const lines = profileLines(profile);
  for (const source of BOARDS) {
    const posting = await db.posting.findFirst({ where: { complete: true, sources: { some: { source } } }, orderBy: { postedAt: "desc" } });
    if (!posting) continue;
    const started = Date.now();
    const requirements = await readRequirements(ai, posting);
    const read = Date.now();
    const answer = await matchProfile(ai, requirements, lines, wishLines(profile), posting);
    const { score, lines: result, breakdown } = scoreOf(requirements, answer.matches, lines, judgedFor(profile, answer));
    console.log(`\n${source}: ${posting.title}: ${score} (${model}, ${((read - started) / 1000).toFixed(0)} s + ${((Date.now() - read) / 1000).toFixed(0)} s)`);
    if (answer.summary) {
      const { role, strengths, gaps } = summaryOf(result, answer.summary);
      console.log([`  ${role}`, ...strengths.map((point) => `  + ${point}`), ...gaps.map((point) => `  - ${point}`)].join("\n"));
    }
    for (const part of breakdown.parts) console.log(`  ${part.id} ${part.points}/${part.max}: ${part.reason}`);
    if (breakdown.cap) console.log(`  capped at ${breakdown.cap.at}: ${breakdown.cap.reason}`);
    for (const line of result) console.log(`  ${line.confirmed ? " " : "?"} ${line.kind} ${line.verdict.padEnd(7)} ${line.text} | ${line.reason} | ${line.evidence.join(" / ")}`);
  }
  await db.$disconnect();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
