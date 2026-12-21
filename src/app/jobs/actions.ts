"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { SCORE_TYPES, scoreSoon } from "@/ai/score";
import { db } from "@/db/client";
import { canScore } from "@/domain/fit";
import { loadProfile } from "@/domain/load-profile";
import { PostingStatus } from "@/generated/prisma/enums";
import { filtersSchema, toScore, type Filters } from "@/postings/query";
import { manualId, readLink } from "@/sources/manual";
import { savePosting } from "@/sources/save";
import { tidy } from "@/sources/text";
import { SourceError, type RawPosting } from "@/sources/types";

export async function markSeen(id: string): Promise<void> {
  const posting = await db.posting.findUnique({ where: { id: z.string().parse(id) }, select: { groupKey: true } });
  if (!posting) return;
  const { count } = await db.posting.updateMany({ where: { groupKey: posting.groupKey, seenAt: null }, data: { seenAt: new Date() } });
  if (count > 0) revalidatePath("/jobs");
}

/** Shows a posting whatever the left-out words say, or leaves that to them again; its group goes with it, as they share the text. */
export async function keepAnyway(id: string, keep: boolean): Promise<void> {
  const posting = await db.posting.findUnique({ where: { id: z.string().parse(id) }, select: { groupKey: true } });
  if (!posting) return;
  await db.posting.updateMany({ where: { groupKey: posting.groupKey, status: "INBOX" }, data: { keepAnyway: z.boolean().parse(keep) } });
  revalidatePath("/jobs");
}

/** Moves a posting and, as the list shows them as one, the rest of its group that was beside it. One applied to moves only by itself. */
export async function setStatus(id: string, status: PostingStatus): Promise<void> {
  const posting = await db.posting.findUnique({ where: { id: z.string().parse(id) }, select: { id: true, groupKey: true, status: true } });
  if (!posting) return;
  await db.posting.updateMany({ where: { OR: [{ id: posting.id }, { groupKey: posting.groupKey, status: posting.status, application: null }] }, data: { status: z.enum(PostingStatus).parse(status), seenAt: new Date(), ...(status === "INBOX" && { keepAnyway: true }) } });
  revalidatePath("/jobs");
}

/** Scores one posting, reading afresh what it asks for. */
export async function scorePosting(id: string): Promise<void> {
  if (canScore(await loadProfile())) await scoreSoon(z.string().parse(id), { again: true });
  revalidatePath("/jobs");
  revalidatePath("/apply/[id]", "page");
}

export async function scoreShown(filters: Filters): Promise<void> {
  if (canScore(await loadProfile())) for (const id of await toScore(filtersSchema.parse(filters))) await scoreSoon(id);
  revalidatePath("/jobs");
}

/** Takes back what is still waiting; a posting being scored right now is finished. */
export async function cancelScoring(): Promise<void> {
  await db.job.deleteMany({ where: { type: { in: SCORE_TYPES }, status: "QUEUED" } });
  revalidatePath("/jobs");
}

const addSchema = z.object({ link: z.string().trim().max(2000), title: z.string().trim().max(300), company: z.string().trim().max(200), place: z.string().trim().max(200), text: z.string().trim().max(60_000) });
export type AddState = { error: string; values: z.output<typeof addSchema> } | null;

export async function addPosting(_: AddState, form: FormData): Promise<AddState> {
  const parsed = addSchema.safeParse(Object.fromEntries(["link", "title", "company", "place", "text"].map((name) => [name, String(form.get(name) ?? "")])));
  if (!parsed.success) return { error: "Something in the form is too long.", values: { link: "", title: "", company: "", place: "", text: "" } };
  const values = parsed.data;
  const fail = (error: string) => ({ error, values });
  if (values.link && !/^https:\/\//i.test(values.link)) return fail("The link has to start with https://.");
  if (!values.link && !values.text) return fail("Add a link or the posting’s text.");
  if (values.text && !values.title) return fail("Add the job title.");

  let raw: RawPosting;
  if (values.text) {
    const remote = /\bremote\b/i.test(values.place);
    raw = {
      externalId: manualId(values.link || `${values.title}\n${values.text}`), url: values.link, title: values.title, company: values.company, place: values.place,
      cities: values.place && !remote ? [values.place.split(",")[0]] : [], remote: remote || null, salary: null, description: tidy(values.text), complete: true, postedAt: new Date(), expiresAt: null,
    };
  } else {
    try {
      const read = await readLink(values.link);
      raw = { ...read, title: values.title || read.title, company: values.company || read.company, place: values.place || read.place };
    } catch (error) {
      if (error instanceof SourceError) return fail(error.message);
      throw error;
    }
  }
  const { id } = await savePosting("MANUAL", raw, null);
  await db.posting.update({ where: { id }, data: { status: "SAVED", seenAt: new Date() } });
  revalidatePath("/jobs");
  redirect(`/jobs?status=SAVED&id=${id}`);
}
