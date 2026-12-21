"use server";

import { isDeepStrictEqual } from "node:util";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { writeSoon } from "@/ai/write";
import { db } from "@/db/client";
import { contentOf } from "@/documents/load";
import { themeOf } from "@/documents/html";
import { emptyJobs, letterSchema, resumeSchema, type Letter, type Resume } from "@/domain/document";
import { canScore } from "@/domain/fit";
import { loadProfile } from "@/domain/load-profile";
import { DocumentKind } from "@/generated/prisma/enums";

const refresh = () => revalidatePath("/apply/[id]", "page");
const newest = (documentId: string) => db.documentVersion.findFirst({ where: { documentId }, orderBy: { createdAt: "desc" } });

export async function writeDocument(postingId: string, kind: DocumentKind): Promise<void> {
  if (canScore(await loadProfile())) await writeSoon(z.string().parse(postingId), z.enum(DocumentKind).parse(kind));
  refresh();
}

/** Keeps an edit as a new version, if anything changed. */
export async function saveDocument(id: string, content: Resume | Letter): Promise<{ error: string | null }> {
  const document = await db.document.findUnique({ where: { id: z.string().parse(id) } });
  if (!document) return { error: "This document no longer exists." };
  const parsed = document.kind === "RESUME" ? resumeSchema.safeParse(content) : letterSchema.safeParse(content);
  if (!parsed.success) return { error: `Something is too long: ${parsed.error.issues[0].path.join(" › ")}.` };
  const empty = document.kind === "RESUME" ? emptyJobs(parsed.data as Resume) : [];
  if (empty.length > 0) return { error: `Every job needs at least one point. Add one to ${empty.join(" and ")}.` };
  const last = await newest(id);
  if (!last || !isDeepStrictEqual(contentOf(document.kind, last.content).content, parsed.data)) await db.documentVersion.create({ data: { documentId: id, content: parsed.data, origin: "EDITED" } });
  refresh();
  return { error: null };
}

/** Puts an older version on top; the ones after it stay. */
export async function restoreVersion(id: string, versionId: string): Promise<void> {
  const version = await db.documentVersion.findFirst({ where: { id: z.string().parse(versionId), documentId: z.string().parse(id) }, include: { document: true } });
  if (version) await db.documentVersion.create({ data: { documentId: id, content: contentOf(version.document.kind, version.content).content, origin: "RESTORED" } });
  refresh();
}

export async function setTheme(id: string, theme: string): Promise<void> {
  await db.document.updateMany({ where: { id: z.string().parse(id) }, data: { theme: themeOf(theme) } });
  refresh();
}
