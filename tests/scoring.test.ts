import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { AiError, type AiProvider } from "@/ai/provider";
import { scoreSoon } from "@/ai/score";
import { db } from "@/db/client";
import { profileSchema } from "@/domain/profile";
import { defineJob, enqueue, pumpAll } from "@/jobs/queue";
import { filtersSchema, listPostings, toScore } from "@/postings/query";
import { savePosting } from "@/sources/save";

const answers = vi.hoisted(() => ({ next: [] as unknown[], asked: [] as string[] }));
vi.mock("@/ai/claude-agent", () => ({
  ClaudeAgentProvider: class {
    async completeJson({ prompt }: { prompt: string }) {
      answers.asked.push(prompt);
      const answer = answers.next.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    }
  } as unknown as new () => AiProvider,
}));

const idle = () => vi.waitFor(async () => expect(await db.job.count({ where: { OR: [{ status: "RUNNING" }, { status: "QUEUED", notBefore: null }] } })).toBe(0), 3_000);
const add = async (title = "Go Developer") => (await savePosting("MANUAL", { externalId: title, url: "", title, company: "", place: "", cities: [], remote: null, salary: null, description: "Must know Go. Kafka is a plus.", complete: true, postedAt: new Date(), expiresAt: null }, null)).id;
const READ = { requirements: [{ quote: "Must know Go", text: "Go", kind: "must" }, { quote: "Kafka is a plus", text: "Kafka", kind: "nice" }] };
const MATCH = { matches: [{ requirement: 1, lines: [1], reason: "You know Go.", verdict: "yes" }, { requirement: 2, lines: [], reason: "Not shown.", verdict: "no" }] };
const saveProfile = () => { const data = profileSchema.parse({ skills: ["Go"], email: "olena@example.com" }); return db.profile.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } }); };

beforeEach(async () => {
  answers.next = []; answers.asked = [];
  await db.job.deleteMany(); await db.posting.deleteMany(); await db.savedSearch.deleteMany(); await db.profile.deleteMany();
});

describe("scoring a posting", () => {
  it("reads it, compares it and keeps the reasons", async () => {
    await saveProfile();
    const id = await add();
    answers.next = [READ, MATCH];
    await scoreSoon(id); await idle();
    expect(await db.posting.findUnique({ where: { id } })).toMatchObject({ score: 75, scoredBy: "Claude Sonnet", scoreLines: [{ verdict: "yes", evidence: ["Skill: Go"] }, { verdict: "no" }] });
    expect(answers.asked.join()).not.toContain("olena@example.com");
  });

  it("weighs the job's level and place against the profile's wishes", async () => {
    const data = profileSchema.parse({ skills: ["Go"], wishes: { levels: ["SENIOR"], modes: ["remote"] } });
    await db.profile.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
    const id = await add("Lead Go Developer");
    answers.next = [READ, { ...MATCH, level: { fit: "above", reason: "It's a lead role." }, place: { fit: "fits", reason: "It's remote." } }];
    await scoreSoon(id); await idle();
    const posting = await db.posting.findUniqueOrThrow({ where: { id } });
    expect(posting.score).toBe(Math.round(((52.5 + 7.5 + 15) / 100) * 100));
    expect(posting.scoreBreakdown).toMatchObject({ parts: [{ id: "requirements" }, { id: "level", points: 7.5 }, { id: "place", points: 15 }], cap: null });
    expect(answers.asked[1]).toContain("Levels: Senior\nWays of working: Remote");
    expect(answers.asked[1]).toContain("Title: Lead Go Developer");
  });

  it("keeps a summary borne out by the comparison", async () => {
    await saveProfile();
    const id = await add();
    const point = (requirement: number, text: string) => ({ requirement, text });
    answers.next = [READ, { ...MATCH, summary: { role: "Payments in Go.", strengths: [point(1, "You know Go."), point(2, "You know Kafka.")], gaps: [point(2, "No Kafka.")] } }];
    await scoreSoon(id); await idle();
    expect((await db.posting.findUniqueOrThrow({ where: { id } })).scoreBreakdown).toMatchObject({ summary: { role: "Payments in Go.", strengths: ["You know Go."], gaps: ["No Kafka."] } });
  });

  it("is due again when the profile changes, without reading the posting anew", async () => {
    await saveProfile();
    const id = await add();
    expect(await toScore(filtersSchema.parse({}))).toEqual([id]);
    answers.next = [READ, MATCH, MATCH];
    await scoreSoon(id); await idle();
    expect(await toScore(filtersSchema.parse({}))).toEqual([]);
    await saveProfile();
    expect(await toScore(filtersSchema.parse({}))).toEqual([id]);
    await scoreSoon(id); await idle();
    expect(answers.asked).toHaveLength(3);
  });

  it("says why it couldn't", async () => {
    await saveProfile();
    const id = await add();
    answers.next = [{ requirements: [] }];
    await scoreSoon(id); await idle();
    expect(await db.job.findFirst()).toMatchObject({ status: "FAILED", error: expect.stringContaining("requirements") });
  });

  it("puts the best fit first and the unscored last", async () => {
    const ids = [await add("A"), await add("B"), await add("C")];
    await db.posting.update({ where: { id: ids[0] }, data: { score: 40 } });
    await db.posting.update({ where: { id: ids[2] }, data: { score: 90 } });
    expect((await listPostings(filtersSchema.parse({ sort: "fit" }))).postings.map((posting) => posting.title)).toEqual(["C", "A", "B"]);
  });
});

describe("the plan's limit", () => {
  it("holds the lane back, then goes on", async () => {
    let limited = true;
    const job = defineJob({ type: "t-limit", payload: z.number(), run: async () => { if (limited) throw new AiError("limit", "Used up.", new Date(Date.now() + 60_000)); return null; } });
    await enqueue(job, 1, { lane: "t-lane" }); await enqueue(job, 2, { lane: "t-lane" });
    await idle();
    expect(await db.job.findMany()).toMatchObject(Array(2).fill({ status: "QUEUED", error: "Used up.", notBefore: expect.any(Date) }));
    await pumpAll();
    expect(await db.job.count({ where: { status: "QUEUED" } })).toBe(2);
    limited = false;
    await db.job.updateMany({ data: { notBefore: new Date(0) } });
    await pumpAll();
    await vi.waitFor(async () => expect(await db.job.count({ where: { status: "DONE", error: null } })).toBe(2), 3_000);
  });
});
