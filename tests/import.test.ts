import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AiError } from "@/ai/provider";
import { applyImport, discardImport, startImport } from "@/app/profile/actions";
import { db } from "@/db/client";
import { printPdf } from "@/documents/pdf";
import { loadProfile } from "@/domain/load-profile";
import { profileSchema } from "@/domain/profile";

// Importing a resume, from the file to the saved profile, with an invented answer from Claude.

const claude = vi.hoisted(() => ({ next: null as unknown, prompts: [] as string[] }));
vi.mock("@/ai/claude-agent", () => ({
  ClaudeAgentProvider: class {
    completeJson = async ({ prompt }: { prompt: string }) => {
      claude.prompts.push(prompt);
      if (claude.next instanceof Error) throw claude.next;
      return claude.next;
    };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`to ${to}`); } }));

const MINE = profileSchema.parse({ name: "Olena Testova", email: "olena@example.com", summary: "My own summary", skills: ["Go"], wishes: { levels: ["SENIOR"], modes: ["remote"] }, references: [{ name: "Ivan" }] });
const READ = { name: "Olena Nova", headline: "Web Engineer", summary: "Theirs", experience: [{ role: "Web Engineer", company: "Acme", bullets: ["Built the shop"] }], skillGroups: [{ name: "Backend", skills: ["Rust"] }] };

let resume: Buffer;
beforeAll(async () => { resume = await printPdf(`<h1>Olena Nova</h1><h2>Web Engineer at Acme</h2><p>${"Built the shop and kept it running for many happy customers. ".repeat(4)}</p>`); }, 60_000);
beforeEach(async () => {
  Object.assign(claude, { next: READ, prompts: [] });
  await db.job.deleteMany(); await db.posting.deleteMany();
  await db.profile.upsert({ where: { id: 1 }, create: { id: 1, data: MINE }, update: { data: MINE } });
});

const upload = (content: BlobPart | null, name = "cv.pdf") => {
  const form = new FormData();
  if (content !== null) form.set("file", new File([content], name));
  return startImport(null, form);
};
const pdf = () => new Uint8Array(resume);
const chosen = (...sections: string[]) => { const form = new FormData(); for (const section of sections) form.append("section", section); return form; };
const settled = () => vi.waitFor(async () => { const job = await db.job.findFirstOrThrow(); expect(["DONE", "FAILED"]).toContain(job.status); return job; }, 5_000);

describe("importing a resume", () => {
  it("reads the PDF, changes nothing by itself, then takes the ticked sections", async () => {
    expect(await upload(pdf())).toBeNull();
    const job = await settled();
    expect(job).toMatchObject({ type: "import-profile", status: "DONE", result: { name: "Olena Nova", summary: "Theirs" } });
    expect(claude.prompts).toHaveLength(1);
    expect(claude.prompts[0]).toContain("Web Engineer at Acme");
    expect(await loadProfile()).toEqual(MINE);

    await expect(applyImport(job.id, chosen("contact", "experience", "skills"))).rejects.toThrow("to /profile");
    const profile = await loadProfile();
    expect(profile).toMatchObject({ name: "Olena Nova", headline: "Web Engineer", skills: ["Rust"], experience: [{ company: "Acme", bullets: ["Built the shop"] }] });
    // Not ticked, not in the resume, or never imported.
    expect(profile).toMatchObject({ summary: "My own summary", email: "olena@example.com", wishes: MINE.wishes, references: MINE.references });
    expect(await db.job.count()).toBe(0);
  });

  it("refuses what it can't read, without asking Claude", async () => {
    expect(await upload(null)).toEqual({ error: "Choose a PDF." });
    expect(await upload("Just some text")).toEqual({ error: "That file couldn’t be read as a PDF." });
    expect((await upload(new Uint8Array(await printPdf("<p>Scan</p>"))))?.error).toContain("no text in that PDF");
    expect([await db.job.count(), claude.prompts.length]).toEqual([0, 0]);
  }, 60_000);

  it("keeps the profile when Claude fails, and can be started again", async () => {
    claude.next = new AiError("answer", "Claude's answer didn't have the expected form. Try again.");
    await upload(pdf());
    const failed = await settled();
    expect(failed).toMatchObject({ status: "FAILED", error: "Claude's answer didn't have the expected form. Try again." });
    await expect(applyImport(failed.id, chosen("contact"))).rejects.toThrow("to /profile");
    expect(await loadProfile()).toEqual(MINE);

    claude.next = READ;
    expect(await upload(pdf())).toBeNull();
    expect(await settled()).toMatchObject({ status: "DONE" });
    expect(await db.job.count()).toBe(1);
  });

  it("can be cancelled while it waits for the plan's limit, and discarded when read", async () => {
    claude.next = new AiError("limit", "Used up.", new Date(Date.now() + 3_600_000));
    await upload(pdf());
    await vi.waitFor(async () => expect(await db.job.findFirst()).toMatchObject({ status: "QUEUED", error: "Used up.", notBefore: expect.any(Date) }), 5_000);
    await discardImport();
    expect(await db.job.count()).toBe(0);

    claude.next = READ;
    await upload(pdf()); await settled();
    await discardImport();
    expect(await db.job.count()).toBe(0);
    expect(await loadProfile()).toEqual(MINE);
  });
});
