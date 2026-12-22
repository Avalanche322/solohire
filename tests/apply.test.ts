import { beforeEach, describe, expect, it, vi } from "vitest";

import { apply, retryMessage, sendMessage } from "@/app/apply/actions";
import { saveDocument } from "@/app/documents/actions";
import { GET } from "@/app/documents/[id]/pdf/route";
import { writeSoon } from "@/ai/write";
import { db } from "@/db/client";
import type { Letter, Resume } from "@/domain/document";
import { profileSchema } from "@/domain/profile";
import { savePosting } from "@/sources/save";

const ai = vi.hoisted(() => ({ next: [] as unknown[], prompts: [] as string[] }));
vi.mock("@/ai/claude-agent", () => ({
  ClaudeAgentProvider: class {
    completeJson = async ({ prompt }: { prompt: string }) => {
      ai.prompts.push(prompt);
      const answer = ai.next.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`to ${to}`); } }));

const idle = () => vi.waitFor(async () => expect(await db.job.count({ where: { status: { in: ["QUEUED", "RUNNING"] } } })).toBe(0), 5_000);
const DRAFT = { headline: "Go Developer", summary: "Writes Go.", experience: [{ job: 1, points: [{ from: [1], text: "Led 4 engineers" }] }, { job: 2, points: [{ from: [2], text: "Built a shop" }] }], projects: [], skills: [1, 2] };
const SAME = { headline: null, summary: null, experience: null, roles: null, projects: null, skills: null };

let postingId = "";
beforeEach(async () => {
  await db.job.deleteMany(); await db.posting.deleteMany();
  Object.assign(ai, { next: [], prompts: [] });
  const data = profileSchema.parse({
    name: "Olena Testova", email: "olena@example.com", phone: "+48 600 000 000", skills: ["Go", "Kafka"],
    experience: [{ role: "Go Developer", company: "Example Pay", bullets: ["Led 4 engineers"] }, { role: "Developer", company: "Sample Soft", bullets: ["Built a shop"] }],
  });
  await db.profile.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
  postingId = (await savePosting("MANUAL", { externalId: "1", url: "", title: "Dev", company: "Acme", place: "", cities: [], remote: null, salary: null, description: "Go", complete: true, postedAt: null, expiresAt: null }, null)).id;
});

const writeResume = async () => {
  ai.next = [DRAFT];
  await writeSoon(postingId, "RESUME"); await idle();
  return (await db.document.findFirstOrThrow()).id;
};
const ask = async (id: string, text: string, answer: unknown) => {
  ai.next = [answer];
  expect(await sendMessage(id, text)).toEqual({ error: null });
  await idle();
};
const versions = (documentId: string) => db.documentVersion.findMany({ where: { documentId }, orderBy: { createdAt: "asc" } });
const messages = (documentId: string) => db.documentMessage.findMany({ where: { documentId }, orderBy: { createdAt: "asc" } });

describe("applying", () => {
  it("starts one application and queues only what's missing", async () => {
    await writeResume();
    // Nothing runs, so what was queued can be counted.
    await db.posting.update({ where: { id: postingId }, data: { score: 80, scoredAt: new Date(Date.now() + 60_000) } });
    ai.next = [{ paragraphs: ["One.", "Two."] }];
    await expect(apply(postingId)).rejects.toThrow(`to /apply/${postingId}`);
    await idle();
    await expect(apply(postingId)).rejects.toThrow(`to /apply/${postingId}`);
    await idle();
    expect(await db.application.count()).toBe(1);
    expect((await db.job.findMany({ orderBy: { createdAt: "asc" } })).map((job) => job.key)).toEqual([`write:${postingId}:RESUME`, `write:${postingId}:LETTER`]);
  });

  it("scores again when the profile is newer than the score, and asks nothing with an empty profile", async () => {
    await db.posting.update({ where: { id: postingId }, data: { score: 80, scoredAt: new Date(0) } });
    ai.next = [new Error("no"), new Error("no"), new Error("no")];
    await expect(apply(postingId)).rejects.toThrow("to /apply");
    await idle();
    expect((await db.job.findMany()).map((job) => job.type).sort()).toEqual(["read-posting", "write-document", "write-document"]);

    await db.job.deleteMany();
    await db.profile.update({ where: { id: 1 }, data: { data: profileSchema.parse({ name: "Olena" }) } });
    await expect(apply(postingId)).rejects.toThrow("to /apply");
    expect(await db.job.count()).toBe(0);
  });
});

describe("the chat about a resume", () => {
  it("changes what was asked for and keeps the rest, edits by hand included", async () => {
    const id = await writeResume();
    const first = (await versions(id))[0].content as Resume;
    await saveDocument(id, { ...first, experience: [first.experience[0], { ...first.experience[1], bullets: ["Built a shop by hand"] }] });
    await ask(id, "Shorter summary", { ...SAME, reply: "Made it shorter.", summary: "Go." });

    const all = await versions(id);
    expect(all.map((version) => version.origin)).toEqual(["WRITTEN", "EDITED", "CHAT"]);
    const now = all[2].content as Resume;
    expect(now).toMatchObject({ headline: "Go Developer", summary: "Go.", contact: { email: "olena@example.com" } });
    expect(now.experience.map((job) => job.bullets)).toEqual([["Led 4 engineers"], ["Built a shop by hand"]]);
    expect((await messages(id)).map(({ role, text, versionId }) => [role, text, versionId])).toEqual([["USER", "Shorter summary", null], ["CLAUDE", "Made it shorter.", all[2].id]]);
    expect(ai.prompts.at(-1)).toContain("Built a shop by hand");
    expect(ai.prompts.at(-1)).not.toMatch(/olena@example\.com|600 000 000/);
  });

  it("changes job titles by hand and on request, and still knows which job is which", async () => {
    const id = await writeResume();
    const first = (await versions(id))[0].content as Resume;
    await saveDocument(id, { ...first, experience: [{ ...first.experience[0], role: "Backend Engineer" }, first.experience[1]] });
    await ask(id, "Fit the title at Sample Soft", { ...SAME, reply: "Developer is now Web Developer.", roles: [{ job: 2, role: " Web Developer " }, { job: 1, role: "" }, { job: 9, role: "Nobody" }] });
    await ask(id, "Reword the first job", { ...SAME, reply: "Done.", experience: [{ job: 1, points: [{ from: [1], text: "Led four engineers" }] }] });
    const now = (await versions(id)).at(-1)!.content as Resume;
    expect(now.experience.map((job) => [job.role, job.company, job.bullets])).toEqual([["Backend Engineer", "Example Pay", ["Led four engineers"]], ["Web Developer", "Sample Soft", ["Built a shop"]]]);
    expect(ai.prompts.at(-1)).toContain("Job 1: Backend Engineer, Example Pay");
    // The profile keeps its own titles.
    expect((await db.profile.findUniqueOrThrow({ where: { id: 1 } })).data).toMatchObject({ experience: [{ role: "Go Developer" }, { role: "Developer" }] });
  });

  it("keeps dates changed by hand when the chat changes that job", async () => {
    const id = await writeResume();
    const first = (await versions(id))[0].content as Resume;
    expect(await saveDocument(id, { ...first, experience: [{ ...first.experience[0], start: "2019", end: "Present" }, first.experience[1]] })).toEqual({ error: null });
    await ask(id, "Reword the first job", { ...SAME, reply: "Done.", experience: [{ job: 1, points: [{ from: [1], text: "Led four engineers" }] }] });
    expect(((await versions(id)).at(-1)!.content as Resume).experience).toMatchObject([{ company: "Example Pay", start: "2019", end: "Present", bullets: ["Led four engineers"] }, { company: "Sample Soft" }]);
    expect(ai.prompts.at(-1)).toContain("Job 1: Go Developer, Example Pay, 2019 – Present");
  });

  it("keeps languages changed by hand when the chat changes the resume", async () => {
    const id = await writeResume();
    const first = (await versions(id))[0].content as Resume;
    expect(await saveDocument(id, { ...first, languages: [{ name: "English", level: "C2" }, { name: "Polish", level: "B1" }] })).toEqual({ error: null });
    await ask(id, "Make the summary shorter", { ...SAME, reply: "Done.", summary: "Go engineer." });
    expect(((await versions(id)).at(-1)!.content as Resume).languages).toEqual([{ name: "English", level: "C2" }, { name: "Polish", level: "B1" }]);
  });

  it("leaves out a point that names no fact of its job, and says so", async () => {
    const id = await writeResume();
    await ask(id, "Add AWS", { ...SAME, reply: "Added it.", experience: [{ job: 1, points: [{ from: [1], text: "Led 4 Go engineers" }, { from: [], text: "Ran AWS" }, { from: [2], text: "Built AWS" }] }], skills: [2, 99] });
    const now = (await versions(id)).at(-1)!.content as Resume;
    expect(now.experience.map((job) => job.bullets)).toEqual([["Led 4 Go engineers"], ["Built a shop"]]);
    expect(now.skills).toEqual([{ name: "", skills: ["Kafka"] }]);
    expect((await messages(id)).at(-1)!.text).toContain("2 points were left out");
  });

  it("never leaves a job without points", async () => {
    const id = await writeResume();
    const first = (await versions(id))[0].content as Resume;
    const without = { ...first, experience: [first.experience[0], { ...first.experience[1], bullets: [" "] }] };
    expect((await saveDocument(id, without)).error).toContain("Add one to Sample Soft");
    await ask(id, "Empty the last job", { ...SAME, reply: "Every job needs one.", experience: [{ job: 2, points: [] }] });
    expect(await versions(id)).toHaveLength(1);
    // One saved before this was asked for can't be downloaded.
    await db.documentVersion.create({ data: { documentId: id, content: without, origin: "WRITTEN" } });
    const answer = await GET(new Request("http://localhost/"), { params: Promise.resolve({ id }) });
    expect([answer.status, await answer.text()]).toEqual([409, expect.stringContaining("Sample Soft")]);
  });

  it("makes no version when nothing changes or everything asked for is unfounded", async () => {
    const id = await writeResume();
    await ask(id, "Why Go?", { ...SAME, reply: "The posting asks for it." });
    await ask(id, "Add AWS", { ...SAME, reply: "Added.", experience: [{ job: 1, points: [{ from: [], text: "Ran AWS" }] }] });
    expect(await versions(id)).toHaveLength(1);
    expect((await messages(id)).map((message) => message.versionId)).toEqual([null, null, null, null]);
  });

  it("keeps a long answer to the employer's questions whole and leaves the resume alone", async () => {
    const id = await writeResume();
    const reply = "1. Yes, I built it at Example Pay.\n\n2. I lead 4 engineers.\n\nAdd yourself: 1, what was hard.";
    await ask(id, "1. Have you built payments?\n2. Do you lead people?", { ...SAME, reply });
    expect((await messages(id)).at(-1)).toMatchObject({ role: "CLAUDE", text: reply, versionId: null });
    expect(await versions(id)).toHaveLength(1);
  });

  it("keeps the request after a failure, so it can be tried again", async () => {
    const id = await writeResume();
    ai.next = [new Error("Claude didn't answer.")];
    await sendMessage(id, "Shorter summary"); await idle();
    expect(await db.job.findFirst({ where: { key: `revise:${id}` } })).toMatchObject({ status: "FAILED", error: "Claude didn't answer." });
    ai.next = [{ ...SAME, reply: "Done.", summary: "Go." }];
    await retryMessage(id); await idle();
    expect((await messages(id)).map((message) => message.role)).toEqual(["USER", "CLAUDE"]);
    // With the last message answered there's nothing to try again.
    await retryMessage(id); await idle();
    expect(await messages(id)).toHaveLength(2);
  });

  it("takes neither an empty message nor one sent while Claude is busy", async () => {
    const id = await writeResume();
    expect((await sendMessage(id, "  ")).error).toMatch(/Write what/);
    expect((await sendMessage(id, "x".repeat(4001))).error).toMatch(/4,000/);
    await db.job.create({ data: { type: "write-document", lane: "held", key: `write:${postingId}:RESUME`, payload: {}, status: "RUNNING" } });
    expect((await sendMessage(id, "Shorter")).error).toMatch(/still working/);
    expect(await messages(id)).toEqual([]);
  });
});

it("changes a letter's body and keeps its greeting", async () => {
  ai.next = [{ paragraphs: ["One.", "Two."] }];
  await writeSoon(postingId, "LETTER"); await idle();
  const { id } = await db.document.findFirstOrThrow();
  await ask(id, "Cut the second part", { reply: "Cut it.", paragraphs: ["One."] });
  expect((await versions(id)).at(-1)!.content as Letter).toMatchObject({ greeting: "Hello, hope you're doing well!", body: "One." });
});
