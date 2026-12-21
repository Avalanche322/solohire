import "server-only";

import { db } from "@/db/client";
import { letterSchema, resumeSchema, type Letter, type Resume } from "@/domain/document";

import { letterHtml, resumeHtml, themeOf, type Theme } from "./html";

export type Content = { kind: "RESUME"; content: Resume } | { kind: "LETTER"; content: Letter };

export const contentOf = (kind: "RESUME" | "LETTER", content: unknown): Content =>
  kind === "RESUME" ? { kind, content: resumeSchema.parse(content) } : { kind, content: letterSchema.parse(content) };

export const htmlOf = (document: Content, theme: Theme) => (document.kind === "RESUME" ? resumeHtml(document.content, theme) : letterHtml(document.content, theme));

/** A document's page: the newest version, or the one asked for. */
export async function loadPage(id: string, versionId: string | null) {
  const document = await db.document.findUnique({
    where: { id },
    include: {
      posting: { select: { title: true, documents: { where: { kind: "RESUME" }, select: { versions: { orderBy: { createdAt: "desc" }, take: 1 } } } } },
      versions: { where: versionId ? { id: versionId } : {}, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  const version = document?.versions[0];
  if (!document || !version) return null;
  const content = contentOf(document.kind, version.content);
  // A letter is named after the resume it goes with, so the two files match.
  const beside = document.posting.documents[0]?.versions[0];
  const resume = content.kind === "RESUME" ? content.content : beside && resumeSchema.parse(beside.content);
  return { document, content, file: fileName(document.kind, resume?.headline || document.posting.title, content.content.contact.name), html: htmlOf(content, themeOf(document.theme)) };
}

/** "CV_AI_Engineer_Olena_Testova.pdf": letters and digits of any language stay, what's between the words becomes "_". */
export function fileName(kind: "RESUME" | "LETTER", role: string, name: string): string {
  const parts = [kind === "RESUME" ? "CV" : "Cover Letter", role.slice(0, 80), name.slice(0, 60)];
  return `${parts.map((part) => part.replace(/[^\p{L}\p{M}\p{N}.+#-]+/gu, "_").replace(/^[_.-]+|[_.-]+$/g, "")).filter(Boolean).join("_")}.pdf`;
}
