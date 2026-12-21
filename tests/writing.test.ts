import { beforeEach, describe, expect, it, vi } from "vitest";

import { restoreVersion, saveDocument } from "@/app/documents/actions";
import { writeSoon } from "@/ai/write";
import { db } from "@/db/client";
import type { Letter } from "@/domain/document";
import { profileSchema } from "@/domain/profile";
import { savePosting } from "@/sources/save";

const paragraphs = vi.hoisted(() => ({ next: ["One.", "Two."] }));
vi.mock("@/ai/claude-agent", () => ({ ClaudeAgentProvider: class { completeJson = async () => ({ paragraphs: paragraphs.next }); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const write = async (postingId: string) => {
  await writeSoon(postingId, "LETTER");
  await vi.waitFor(async () => expect(await db.job.count({ where: { status: { in: ["QUEUED", "RUNNING"] } } })).toBe(0), 3_000);
};
const versions = async () => (await db.documentVersion.findMany({ orderBy: { createdAt: "asc" } })).map((version) => [version.origin, (version.content as Letter).body]);

beforeEach(async () => {
  await db.job.deleteMany(); await db.posting.deleteMany();
  const data = profileSchema.parse({ name: "Olena", skills: ["Go"] });
  await db.profile.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
});

describe("a letter", () => {
  it("keeps every version: written, edited, written again and restored", async () => {
    const { id: postingId } = await savePosting("MANUAL", { externalId: "1", url: "", title: "Dev", company: "Acme", place: "", cities: [], remote: null, salary: null, description: "Go", complete: true, postedAt: null, expiresAt: null }, null);
    await write(postingId);
    const { id } = await db.document.findFirstOrThrow();
    const [first] = await db.documentVersion.findMany();
    expect(first.content).toMatchObject({ greeting: "Hello, hope you're doing well!", body: "One.\n\nTwo.", contact: { name: "Olena" } });

    expect(await saveDocument(id, first.content as Letter)).toEqual({ error: null });
    expect(await versions()).toHaveLength(1);
    await saveDocument(id, { ...(first.content as Letter), body: "Mine." });
    expect((await saveDocument(id, { ...(first.content as Letter), body: "x".repeat(9000) })).error).toMatch(/too long/);
    paragraphs.next = ["Three.", "Four."];
    await write(postingId);
    await restoreVersion(id, first.id);
    expect(await versions()).toEqual([["WRITTEN", "One.\n\nTwo."], ["EDITED", "Mine."], ["WRITTEN", "Three.\n\nFour."], ["RESTORED", "One.\n\nTwo."]]);
    expect(await db.document.count()).toBe(1);
  });
});
