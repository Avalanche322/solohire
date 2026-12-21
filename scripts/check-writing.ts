// `npm run check:writing -- [haiku|sonnet|opus] [folder]`: writes a resume and a letter for one
// collected posting from an invented profile. It saves only the PDFs, and only if a folder is given.
import { writeFile } from "node:fs/promises";
import path from "node:path";

import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  const { modelSchema } = await import("../src/ai/models");
  const { providerFor } = await import("../src/ai/settings");
  const { writeLetter, writeResume } = await import("../src/ai/write");
  const { db } = await import("../src/db/client");
  const { letterHtml, resumeHtml } = await import("../src/documents/html");
  const { printPdf } = await import("../src/documents/pdf");
  const { letterTexts, resumeTexts } = await import("../src/domain/document");
  const { checkFacts } = await import("../src/domain/fact-check");
  const { profileSchema } = await import("../src/domain/profile");

  const ai = providerFor(modelSchema.parse(process.argv[2] ?? "sonnet"));
  const folder = process.argv[3];
  const profile = profileSchema.parse({
    name: "Olena Testova", headline: "Senior Backend Engineer", email: "olena@example.com", phone: "+48 600 000 000", location: "Wrocław, Poland", links: [{ label: "GitHub", url: "github.com/example-olena" }],
    summary: "Backend engineer building payment systems.",
    experience: [
      { role: "Senior Go Developer", company: "Example Pay", location: "Wrocław", start: "March 2022", end: "Present", bullets: ["Cut settlement time from 40 to 6 minutes for 1.2 million daily payments", "Led a team of 4 engineers", "Moved 12 services from cron jobs to Kafka consumers", "Introduced contract tests between services"] },
      { role: "Backend Developer", company: "Sample Soft", location: "Lviv", start: "2019", end: "2022", bullets: ["Built a PostgreSQL reporting service used by 30 clients", "Wrote REST APIs in Go for a warehouse app"] },
    ],
    projects: [{ name: "Tiny Queue", url: "github.com/example-olena/queue", bullets: ["Wrote a small job queue in Go on top of PostgreSQL"] }],
    education: [{ degree: "BSc Computer Science", school: "Example University", start: "2015", end: "2019" }],
    skills: ["Go", "PostgreSQL", "Kafka", "Docker", "REST", "gRPC", "Photoshop"], languages: [{ name: "Ukrainian", level: "native" }, { name: "English", level: "C1" }, { name: "Polish", level: "B1" }],
  });
  const posting = await db.posting.findFirst({ where: { complete: true, title: { contains: "golang", mode: "insensitive" }, sources: { some: { source: "DOU" } } }, orderBy: { postedAt: "desc" } });
  if (!posting) throw new Error("There's no collected Go posting from DOU to write for.");
  console.log(`${posting.title}, ${posting.company}\n`);
  const source = `${posting.title}\n${posting.description}`;
  const [resume, letter] = await Promise.all([writeResume(ai, posting, profile), writeLetter(ai, posting, profile)]);
  console.log(JSON.stringify({ headline: resume.headline, summary: resume.summary, points: resume.experience.map((job) => job.bullets), projects: resume.projects.map((project) => project.bullets), skills: resume.skills }, null, 1));
  console.log("Doubts:", checkFacts(resumeTexts(resume, profile), profile, source).map((doubt) => `${doubt.where}: ${doubt.found.join(", ")}`));
  console.log(`\n${letter.greeting}\n\n${letter.body}\n`);
  console.log("Doubts:", checkFacts(letterTexts(letter), profile, source, `${posting.company}\n${posting.title}`).map((doubt) => `${doubt.where}: ${doubt.found.join(", ")}${doubt.inPosting ? " (in the posting)" : ""}`));
  if (folder) {
    await writeFile(path.join(folder, "resume-classic.pdf"), await printPdf(resumeHtml(resume, "classic")));
    await writeFile(path.join(folder, "resume-modern.pdf"), await printPdf(resumeHtml(resume, "modern")));
    await writeFile(path.join(folder, "letter-classic.pdf"), await printPdf(letterHtml(letter, "classic")));
  }
  await db.$disconnect();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
