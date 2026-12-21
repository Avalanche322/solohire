import { expect, it, vi } from "vitest";

import { GET as exportAll } from "@/app/export/route";
import { GET as pdf } from "@/app/documents/[id]/pdf/route";
import { saveDocument } from "@/app/documents/actions";
import { move, startFor } from "@/applications/store";
import { scoreSoon } from "@/ai/score";
import { writeSoon } from "@/ai/write";
import { db } from "@/db/client";
import type { Resume } from "@/domain/document";
import { profileSchema } from "@/domain/profile";
import { filtersSchema, listPostings } from "@/postings/query";
import { collect } from "@/sources/collect";

// The whole way from a search to an offer, with an invented site and invented answers.

const answers = vi.hoisted(() => ({ next: [] as unknown[] }));
vi.mock("@/ai/claude-agent", () => ({ ClaudeAgentProvider: class { completeJson = async () => answers.next.shift(); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const idle = () => vi.waitFor(async () => { expect(await db.job.findMany({ where: { status: { not: "DONE" } } })).toEqual([]); }, 5_000);

it("goes from a search to an offer", async () => {
  await db.job.deleteMany(); await db.posting.deleteMany(); await db.savedSearch.deleteMany();
  const data = profileSchema.parse({ name: "Olena Testova", experience: [{ role: "Go Developer", company: "Example Pay", bullets: ["Led 4 engineers"] }], skills: ["Go"] });
  await db.profile.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });

  const search = await db.savedSearch.create({ data: { name: "Go", keywords: ["go"], sources: ["DOU"] } });
  await collect(search.id, "DOU", async () => ({ warnings: [], postings: [{ externalId: "7", url: "https://example.com/7", title: "Go Developer", company: "Acme", place: "", cities: [], remote: true, salary: null, description: "Go is required.", complete: true, postedAt: new Date(), expiresAt: null }] }));
  const [posting] = (await listPostings(filtersSchema.parse({ search: search.id }))).postings;

  answers.next = [{ requirements: [{ quote: "Go is required", text: "Go", kind: "must" }] }, { matches: [{ requirement: 1, lines: [1], reason: "Yes.", verdict: "yes" }] }];
  await scoreSoon(posting.id); await idle();
  expect((await db.posting.findUniqueOrThrow({ where: { id: posting.id } })).score).toBe(100);

  const applicationId = await startFor(posting.id);
  answers.next = [{ headline: "Go Developer", summary: "Writes Go.", experience: [{ job: 1, points: [{ from: [1], text: "Led 4 engineers" }] }], projects: [], skills: [1] }];
  await writeSoon(posting.id, "RESUME"); await idle();
  const document = await db.document.findFirstOrThrow({ include: { versions: true } });
  await saveDocument(document.id, { ...(document.versions[0].content as Resume), summary: "Writes Go every day." });

  const response = await pdf(new Request(`http://localhost/documents/${document.id}/pdf`), { params: Promise.resolve({ id: document.id }) });
  expect(response.headers.get("content-disposition")).toContain("CV_Go_Developer_Olena_Testova.pdf");
  expect(Buffer.from(await response.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");

  for (const status of ["SENT", "INTERVIEW", "OFFER"] as const) await move(applicationId, status);

  const exported = await (await exportAll()).text();
  const all = JSON.parse(exported);
  expect(all.postings).toHaveLength(1);
  expect(all.postings[0]).toMatchObject({ score: 100, application: { status: "OFFER", events: [{ status: "DRAFT" }, { status: "SENT" }, { status: "INTERVIEW" }, { status: "OFFER" }] }, documents: [{ versions: [{ origin: "WRITTEN" }, { origin: "EDITED" }] }] });
  expect(all.profile.data.name).toBe("Olena Testova");
  expect(exported).not.toContain(process.env.CLAUDE_CODE_OAUTH_TOKEN);
}, 60_000);
