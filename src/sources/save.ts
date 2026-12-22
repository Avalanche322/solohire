import "server-only";

import { randomUUID } from "node:crypto";

import { db } from "@/db/client";
import { loadProfile } from "@/domain/load-profile";
import { Prisma } from "@/generated/prisma/client";
import type { PostingStatus, Source } from "@/generated/prisma/enums";

import { companyKey, sameJob, sameText, titleKey } from "./dedupe";
import { groupFor, lockPostings, settle } from "./groups";
import { PAID } from "./labels";
import { languageOf } from "./language";
import { mentionsIn, mineFrom } from "./left-out";
import { cityKeys } from "./text";
import { keptWords } from "./titles";
import type { RawPosting } from "./types";

// Putting what a source found into the database: a known posting is only marked
// as seen again, the same job from another site joins it, and the rest are new
// or join a group of the same job.

const MAX_TEXT = 60_000;
/** `added`: a job that wasn't here. `duplicate`: a posting that wasn't, of a job that was. */
export async function savePosting(source: Source, raw: RawPosting, searchId: string | null): Promise<{ id: string; added: boolean; duplicate: boolean }> {
  const mine = mineFrom((await loadProfile()).skills);
  const mentions = (title: string) => mentionsIn({ title, description: raw.description.slice(0, MAX_TEXT) }, mine);
  /** The full text read later replaces what a list gave, an old score goes with it, and the posting may turn out to be of another group. */
  const fullText = async (tx: Prisma.TransactionClient, stored: { id: string; title: string; companyKey: string; titleKey: string; groupKey: string; status: PostingStatus }) => {
    const description = raw.description.slice(0, MAX_TEXT);
    const groupKey = await groupFor(tx, { ...stored, description, complete: true }, stored);
    const leaves = groupKey !== stored.groupKey && (await tx.posting.count({ where: { groupKey: stored.groupKey } })) > 1;
    // What was decided about the group it leaves was about another job, unless this one is applied to.
    const undecided = leaves && stored.status !== "INBOX" && !(await tx.application.count({ where: { postingId: stored.id } }));
    return {
      description, language: languageOf(`${raw.title}\n${raw.description}`), complete: true, requirements: Prisma.DbNull, score: null, scoreLines: Prisma.DbNull, scoreBreakdown: Prisma.DbNull, scoredAt: null, mentionsKey: mine.key, mentions: { deleteMany: {}, create: mentions(stored.title) },
      groupKey: groupKey ?? (leaves ? randomUUID() : stored.groupKey), ...(undecided && { status: "INBOX" as const, seenAt: null }),
    };
  };
  return db.$transaction(async (tx) => {
    // Sources run side by side; one save at a time keeps the same job from landing twice.
    await lockPostings(tx);
    const now = new Date();
    const link = searchId ? { searches: { connect: { id: searchId } } } : {};

    const known = await tx.postingSource.findUnique({ where: { source_externalId: { source, externalId: raw.externalId } } });
    if (known) {
      await tx.postingSource.update({ where: { id: known.id }, data: { lastSeen: now, url: raw.url } });
      const stored = await tx.posting.findUniqueOrThrow({ where: { id: known.postingId }, select: { id: true, title: true, complete: true, companyKey: true, titleKey: true, groupKey: true, status: true } });
      const text = !stored.complete && raw.complete ? await fullText(tx, stored) : null;
      // A site may move the end date either way, or close a posting early.
      const ends = raw.expiresAt ? { expiresAt: raw.expiresAt } : {};
      await tx.posting.update({ where: { id: known.postingId }, data: { ...link, ...text, ...ends } });
      if (text) await settle(tx, text.groupKey);
      return { id: known.postingId, added: false, duplicate: false };
    }

    const keys = { companyKey: companyKey(raw.company), titleKey: titleKey(raw.title) };
    const origin = { source, externalId: raw.externalId, url: raw.url };
    if (keys.companyKey) {
      // Two postings of one site are two postings, so only other sites' are compared.
      const candidates = await tx.posting.findMany({ where: { ...keys, sources: { none: { source } } }, take: 20 });
      const twin = candidates.find((candidate) => sameJob(candidate, raw));
      if (twin) {
        const better = !twin.complete && raw.complete ? await fullText(tx, twin) : null;
        const salary = twin.salaryCurrency === null && raw.salary ? salaryFields(raw) : {};
        await tx.posting.update({ where: { id: twin.id }, data: { ...better, ...salary, ...link, sources: { create: origin } } });
        if (better) await settle(tx, better.groupKey);
        return { id: twin.id, added: false, duplicate: true };
      }
    }

    if (keys.companyKey && PAID.some((paid) => paid === source)) {
      // On these a company often posts one job once per city: the same text is one posting with all its cities.
      const candidates = await tx.posting.findMany({ where: { ...keys, sources: { some: { source } } }, take: 50 });
      const twin = candidates.find((candidate) => sameText(candidate.description, raw.description));
      if (twin) {
        const here = cityKeys(raw.cities);
        // One that names no city may be anywhere, so the whole has none to be filtered by.
        const cities = twin.cities.length > 0 && here.length > 0 ? [...new Set([...twin.cities, ...here])] : [];
        const place = [...new Set([...twin.place.split("; "), raw.place].filter(Boolean))].join("; ").slice(0, 300);
        await tx.posting.update({ where: { id: twin.id }, data: { ...link, cities, place, remote: twin.remote || raw.remote, sources: { create: origin } } });
        return { id: twin.id, added: false, duplicate: true };
      }
    }

    const groupKey = await groupFor(tx, { ...keys, description: raw.description.slice(0, MAX_TEXT), complete: raw.complete });
    const created = await tx.posting.create({
      data: {
        ...keys, ...link, ...salaryFields(raw), ...(groupKey && { groupKey }),
        title: raw.title.slice(0, 300), titleWords: keptWords(raw.title), company: raw.company.slice(0, 200), place: raw.place.slice(0, 300), cities: cityKeys(raw.cities), remote: raw.remote,
        description: raw.description.slice(0, MAX_TEXT), language: languageOf(`${raw.title}\n${raw.description}`), complete: raw.complete, postedAt: raw.postedAt, expiresAt: raw.expiresAt, mentionsKey: mine.key, mentions: { create: mentions(raw.title) },
        sources: { create: origin },
      },
    });
    // A copy of a job already saved, dismissed or seen is that too.
    if (groupKey) await settle(tx, groupKey);
    return { id: created.id, added: groupKey === null, duplicate: groupKey !== null };
  });
}

/** Tells the language of postings saved before it was kept; returns how many were done. */
export async function fillLanguages(batch = 200): Promise<number> {
  let done = 0;
  for (;;) {
    const rows = await db.posting.findMany({ where: { language: null }, select: { id: true, title: true, description: true }, take: batch });
    if (rows.length === 0) return done;
    await db.$transaction(rows.map((row) => db.posting.update({ where: { id: row.id }, data: { language: languageOf(`${row.title}\n${row.description}`) } })));
    done += rows.length;
  }
}

/** Splits the titles of postings saved before their words were kept; returns how many were done. */
export async function fillTitleWords(): Promise<number> {
  const rows = await db.posting.findMany({ where: { titleWords: { isEmpty: true } }, select: { id: true, title: true } });
  for (let at = 0; at < rows.length; at += 200) await db.$transaction(rows.slice(at, at + 200).map((row) => db.posting.update({ where: { id: row.id }, data: { titleWords: keptWords(row.title) } })));
  return rows.length;
}

/** Looks for left-out technologies in postings not read with the present rules and profile; returns how many were done. */
export async function fillMentions(batch = 300): Promise<number> {
  const mine = mineFrom((await loadProfile()).skills);
  for (let done = 0; ; ) {
    const count = await db.$transaction(async (tx) => {
      await lockPostings(tx);
      const rows = await tx.posting.findMany({ where: { mentionsKey: { not: mine.key } }, select: { id: true, title: true, description: true }, take: batch });
      const ids = { in: rows.map((row) => row.id) };
      await tx.postingMention.deleteMany({ where: { postingId: ids } });
      await tx.postingMention.createMany({ data: rows.flatMap((row) => mentionsIn(row, mine).map((mention) => ({ postingId: row.id, ...mention }))) });
      await tx.posting.updateMany({ where: { id: ids }, data: { mentionsKey: mine.key } });
      return rows.length;
    }, { timeout: 30_000, maxWait: 30_000 });
    done += count;
    if (count < batch) return done;
  }
}

const salaryFields = ({ salary }: RawPosting) => ({ salaryMin: salary?.min ?? null, salaryMax: salary?.max ?? null, salaryCurrency: salary?.currency ?? null, salaryPeriod: salary?.period ?? null, salaryApprox: salary?.approx ?? false });
