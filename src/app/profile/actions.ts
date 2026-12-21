"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { extractText, getDocumentProxy } from "unpdf";
import { z } from "zod";

import { importProfileJob } from "@/ai/import-profile";
import { AI_LANE } from "@/ai/models";
import { loadSettings } from "@/ai/settings";
import { db } from "@/db/client";
import { profileSchema, withSections, type ProfileData } from "@/domain/profile";
import { loadProfile } from "@/domain/load-profile";
import { enqueue } from "@/jobs/queue";
import { fillMentions } from "@/sources/save";
import { tidy } from "@/sources/text";

async function store(data: ProfileData) {
  await db.profile.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
  // Other languages may make other postings fit. The profile is saved all the same if this fails; the next start tries again.
  await fillMentions().catch((error: unknown) => console.error("[left out]", error instanceof Error ? error.message : error));
  revalidatePath("/profile");
}

export async function saveProfile(data: ProfileData): Promise<{ error: string | null }> {
  const parsed = profileSchema.safeParse(data);
  if (!parsed.success) return { error: `Something is too long: ${parsed.error.issues[0].path.join(" › ")}.` };
  await store(parsed.data);
  return { error: null };
}

// A waiting one may go too: it can be held back for hours by the Claude plan's limit.
const forgetImports = () => db.job.deleteMany({ where: { type: "import-profile", status: { in: ["DONE", "FAILED", "QUEUED"] } } });

export async function startImport(_: { error: string } | null, form: FormData): Promise<{ error: string } | null> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PDF." };
  if (file.size > 9 * 1024 * 1024) return { error: "The file is too big. Use one under 9 MB." };
  let text: string;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    text = tidy((await extractText(pdf, { mergePages: false })).text.join("\n\n")).slice(0, 100_000);
  } catch {
    return { error: "That file couldn’t be read as a PDF." };
  }
  if (text.length < 100) return { error: "There’s no text in that PDF. It may be a scan; use one exported from a text editor." };
  await forgetImports();
  const { reading } = await loadSettings();
  await enqueue(importProfileJob, { text, model: reading }, { lane: AI_LANE, key: "import-profile" });
  revalidatePath("/profile/import");
  return null;
}

export async function applyImport(jobId: string, form: FormData): Promise<void> {
  const job = await db.job.findFirst({ where: { id: z.string().parse(jobId), type: "import-profile", status: "DONE" } });
  if (job) await store(withSections(await loadProfile(), profileSchema.parse(job.result), form.getAll("section").map(String)));
  await forgetImports();
  redirect("/profile");
}

export async function discardImport(): Promise<void> {
  await forgetImports();
  revalidatePath("/profile/import");
}
