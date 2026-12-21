import "server-only";

import { db } from "@/db/client";
import { loadProfile } from "@/domain/load-profile";
import { Prisma } from "@/generated/prisma/client";
import type { Source } from "@/generated/prisma/enums";

import { companyKey, sameJob, sameText, sameWords, titleKey, wordsOf } from "./dedupe";
import { PAID } from "./labels";
import { languageOf } from "./language";
import { mentionsIn, mineFrom } from "./left-out";
import { cityKeys } from "./text";
import { keptWords } from "./titles";
import type { RawPosting } from "./types";

// Putting what a source found into the database: a known posting is only marked
// as seen again, the same job from another site joins it, the rest are new.

const MAX_TEXT = 60_000;
/** Held while postings change, so that two writers never work from the same old text. */
const lock = (tx: Prisma.TransactionClient) => tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;

/** The group of the company's posting with this description, if there's one. Without a company nothing is grouped. */
async function groupOf(tx: Prisma.TransactionClient, company: string, description: string, except?: string): Promise<{ groupKey?: string }> {
  if (!company) return {};
  const words = wordsOf(description);
  const rows = await tx.posting.findMany({ where: { companyKey: company, ...(except && { id: { not: except } }) }, orderBy: { createdAt: "asc" }, select: { groupKey: true, description: true } });
  const twin = rows.find((row) => sameWords(words, wordsOf(row.description)));
  return twin ? { groupKey: twin.groupKey } : {};
}

export async function savePosting(source: Source, raw: RawPosting, searchId: string | null): Promise<{ id: string; added: boolean }> {
  const mine = mineFrom((await loadProfile()).skills);
  const mentions = (title: string) => mentionsIn({ title, description: raw.description.slice(0, MAX_TEXT) }, mine);
  return db.$transaction(async (tx) => {
    // Sources run side by side; one save at a time keeps the same job from landing twice.
    await lock(tx);
    const now = new Date();
    const link = searchId ? { searches: { connect: { id: searchId } } } : {};

    const known = await tx.postingSource.findUnique({ where: { source_externalId: { source, externalId: raw.externalId } } });
    if (known) {
      await tx.postingSource.update({ where: { id: known.id }, data: { lastSeen: now, url: raw.url } });
      const stored = await tx.posting.findUniqueOrThrow({ where: { id: known.postingId }, select: { title: true, complete: true, companyKey: true } });
      // The full text read later replaces what a list gave, and an old score goes with it.
      const text = !stored.complete && raw.complete ? { description: raw.description.slice(0, MAX_TEXT), language: languageOf(`${raw.title}\n${raw.description}`), complete: true, requirements: Prisma.DbNull, score: null, scoreLines: Prisma.DbNull, scoreBreakdown: Prisma.DbNull, scoredAt: null, mentionsKey: mine.key, mentions: { deleteMany: {}, create: mentions(stored.title) }, ...(await groupOf(tx, stored.companyKey, raw.description, known.postingId)) } : {};
      // A site may move the end date either way, or close a posting early.
      const ends = raw.expiresAt ? { expiresAt: raw.expiresAt } : {};
      await tx.posting.update({ where: { id: known.postingId }, data: { ...link, ...text, ...ends } });
      return { id: known.postingId, added: false };
    }

    const keys = { companyKey: companyKey(raw.company), titleKey: titleKey(raw.title) };
    const origin = { source, externalId: raw.externalId, url: raw.url };
    if (keys.companyKey) {
      // Two postings of one site are two postings, so only other sites' are compared.
      const candidates = await tx.posting.findMany({ where: { ...keys, sources: { none: { source } } }, take: 20 });
      const twin = candidates.find((candidate) => sameJob(candidate, raw));
      if (twin) {
        const better = !twin.complete && raw.complete ? { description: raw.description.slice(0, MAX_TEXT), language: languageOf(`${raw.title}\n${raw.description}`), complete: true, requirements: Prisma.DbNull, score: null, scoreLines: Prisma.DbNull, scoreBreakdown: Prisma.DbNull, scoredAt: null, mentionsKey: mine.key, mentions: { deleteMany: {}, create: mentions(twin.title) }, ...(await groupOf(tx, twin.companyKey, raw.description, twin.id)) } : {};
        const salary = twin.salaryCurrency === null && raw.salary ? salaryFields(raw) : {};
        await tx.posting.update({ where: { id: twin.id }, data: { ...better, ...salary, ...link, sources: { create: origin } } });
        return { id: twin.id, added: false };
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
        return { id: twin.id, added: false };
      }
    }

    const created = await tx.posting.create({
      data: {
        ...keys, ...link, ...salaryFields(raw), ...(await groupOf(tx, keys.companyKey, raw.description)),
        title: raw.title.slice(0, 300), titleWords: keptWords(raw.title), company: raw.company.slice(0, 200), place: raw.place.slice(0, 300), cities: cityKeys(raw.cities), remote: raw.remote,
        description: raw.description.slice(0, MAX_TEXT), language: languageOf(`${raw.title}\n${raw.description}`), complete: raw.complete, postedAt: raw.postedAt, expiresAt: raw.expiresAt, mentionsKey: mine.key, mentions: { create: mentions(raw.title) },
        sources: { create: origin },
      },
    });
    return { id: created.id, added: true };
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
      await lock(tx);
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

/** Groups postings saved before groups were kept; returns how many joined another's. */
export async function groupAll(): Promise<number> {
  const rows = await db.posting.findMany({ where: { companyKey: { not: "" } }, orderBy: { createdAt: "asc" }, select: { id: true, companyKey: true, groupKey: true, description: true } });
  const seen = new Map<string, { groupKey: string; words: Set<string> }[]>();
  let joined = 0;
  for (const { id, companyKey: company, groupKey, description } of rows) {
    const words = wordsOf(description);
    const others = seen.get(company) ?? [];
    const key = others.find((other) => sameWords(words, other.words))?.groupKey ?? groupKey;
    seen.set(company, [...others, { groupKey: key, words }]);
    if (key === groupKey) continue;
    await db.posting.update({ where: { id }, data: { groupKey: key } });
    joined++;
  }
  return joined;
}

const salaryFields = ({ salary }: RawPosting) => ({ salaryMin: salary?.min ?? null, salaryMax: salary?.max ?? null, salaryCurrency: salary?.currency ?? null, salaryPeriod: salary?.period ?? null, salaryApprox: salary?.approx ?? false });
