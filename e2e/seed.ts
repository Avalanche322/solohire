import { PrismaPg } from "@prisma/adapter-pg";
import { require as load } from "tsx/cjs/api";

import { assembleLetter, assembleResume } from "@/domain/document";
import { profileSchema } from "@/domain/profile";
import type { ApplicationStatus, Source } from "@/generated/prisma/enums";
import { companyKey, titleKey } from "@/sources/dedupe";

import { E2E_DATABASE_URL } from "./database";

// Invented data, put straight into the tests' own database.

// Playwright can't read Prisma's generated client, an ES module in TypeScript; tsx can.
const { PrismaClient } = load("../src/generated/prisma/client.ts", __filename) as typeof import("@/generated/prisma/client");

export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: E2E_DATABASE_URL }) });

export const PROFILE = profileSchema.parse({
  name: "Olena Testova", headline: "Full Stack Engineer", email: "olena@example.com", location: "Warsaw, Poland",
  experience: [
    { role: "Full Stack Engineer", company: "Northwind Pay", start: "March 2022", end: "Present", tech: "React, Node.js", bullets: ["Built the refunds dashboard in React", "Led a team of 3 engineers"] },
    { role: "Frontend Developer", company: "Contoso Travel", start: "2019", end: "2022", bullets: ["Rebuilt the booking flow"] },
  ],
  skills: ["React", "Node.js", "PostgreSQL"], languages: [{ name: "English", level: "C1" }],
});

/** Empties the database and puts the profile in. Work left from the test before is let finish first. */
export async function reset(): Promise<void> {
  await db.job.deleteMany({ where: { status: "QUEUED" } });
  for (let tries = 0; tries < 100 && (await db.job.count({ where: { status: "RUNNING" } })) > 0; tries++) await new Promise((done) => setTimeout(done, 100));
  await db.job.deleteMany();
  await db.posting.deleteMany();
  await db.savedSearch.deleteMany();
  await db.settings.deleteMany();
  await db.profile.upsert({ where: { id: 1 }, create: { id: 1, data: PROFILE }, update: { data: PROFILE } });
}

const DAY = 86_400_000;
type New = { title: string; company: string; source?: Source; remote?: boolean; daysAgo?: number };

export async function addPosting({ title, company, source = "DOU", remote = false, daysAgo = 0 }: New): Promise<string> {
  const { id } = await db.posting.create({
    data: {
      title, company, place: "Warsaw", cities: ["Warsaw"], remote, titleKey: titleKey(title), companyKey: companyKey(company), language: "en", seenAt: new Date(),
      description: `${company} is looking for a ${title}.\n- React in production\n- PostgreSQL\n- Kubernetes is a plus`, postedAt: new Date(Date.now() - daysAgo * DAY),
      sources: { create: { source, externalId: `${title} ${company}`, url: "https://example.com/job" } },
    },
  });
  return id;
}

/** A posting applied to, with a resume and a letter written for it. */
export async function addApplication(title: string, company: string, status: ApplicationStatus = "DRAFT"): Promise<string> {
  const postingId = await addPosting({ title, company });
  const resume = assembleResume(PROFILE, {
    headline: "Full Stack Engineer", summary: "Builds payment products in React and Node.js.", projects: [], skills: [1, 2],
    experience: [{ job: 1, points: [{ from: [1], text: "Built the refunds dashboard in React" }] }, { job: 2, points: [{ from: [3], text: "Rebuilt the booking flow" }] }],
  });
  const letter = assembleLetter(PROFILE, ["At Northwind Pay I built the refunds dashboard.", "I'd be glad to talk."], new Date());
  await db.posting.update({ where: { id: postingId }, data: { status: "SAVED" } });
  await db.application.create({ data: { postingId, status, events: { create: { status, on: new Date(new Date().toISOString().slice(0, 10)) } } } });
  await db.document.create({ data: { postingId, kind: "RESUME", versions: { create: { content: resume, origin: "WRITTEN" } } } });
  await db.document.create({ data: { postingId, kind: "LETTER", versions: { create: { content: letter, origin: "WRITTEN" } } } });
  return postingId;
}
