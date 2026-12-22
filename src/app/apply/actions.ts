"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { reviseKey, reviseSoon } from "@/ai/revise";
import { borrowScore, scoreSoon } from "@/ai/score";
import { writeKey, writeSoon } from "@/ai/write";
import { startFor } from "@/applications/store";
import { db } from "@/db/client";
import { canScore } from "@/domain/fit";
import { loadProfile } from "@/domain/load-profile";

const idSchema = z.string().min(1).max(40);
const KINDS = ["RESUME", "LETTER"] as const;

/** Starts an application: puts it on the board, has what's missing written and scored, and opens its page. */
export async function apply(postingId: string): Promise<void> {
  const id = idSchema.parse(postingId);
  await startFor(id);
  await borrowScore(id);
  const [posting, profile, profileRow] = await Promise.all([
    db.posting.findUniqueOrThrow({ where: { id }, select: { score: true, scoredAt: true, documents: { select: { kind: true } } } }),
    loadProfile(), db.profile.findUnique({ where: { id: 1 }, select: { updatedAt: true } }),
  ]);
  if (canScore(profile)) {
    for (const kind of KINDS) if (!posting.documents.some((document) => document.kind === kind)) await writeSoon(id, kind);
    if (posting.score === null || (posting.scoredAt && profileRow && posting.scoredAt < profileRow.updatedAt)) await scoreSoon(id);
  }
  revalidatePath("/", "layout");
  redirect(`/apply/${id}`);
}

const textSchema = z.string().trim().min(1, "Write what to change or ask.").max(4000, "Keep it under 4,000 characters.");

/** Adds a request to a document's chat and has Claude answer it. */
export async function sendMessage(documentId: string, value: string): Promise<{ error: string | null }> {
  const id = idSchema.parse(documentId);
  const text = textSchema.safeParse(value);
  if (!text.success) return { error: text.error.issues[0].message };
  const document = await db.document.findUnique({ where: { id }, select: { postingId: true, kind: true } });
  if (!document) return { error: "This document no longer exists." };
  const busy = await db.job.count({ where: { key: { in: [reviseKey(id), writeKey(document.postingId, document.kind)] }, status: { in: ["QUEUED", "RUNNING"] } } });
  if (busy > 0) return { error: "Claude is still working on this document. Send it once that’s done." };
  await db.documentMessage.create({ data: { documentId: id, role: "USER", text: text.data } });
  await reviseSoon(id);
  revalidatePath("/apply/[id]", "page");
  return { error: null };
}

/** Asks again after a failure; the request is still the chat's last message. */
export async function retryMessage(documentId: string): Promise<void> {
  await reviseSoon(idSchema.parse(documentId));
  revalidatePath("/apply/[id]", "page");
}
