import "server-only";

import { z } from "zod";

import { periodStart } from "@/applications/stats";
import { today } from "@/applications/status";
import { db } from "@/db/client";
import type { Prisma } from "@/generated/prisma/client";
import { PostingStatus, Source } from "@/generated/prisma/enums";
import { companyKey } from "@/sources/dedupe";
import { technologyOf } from "@/sources/left-out";
import { cityKeys } from "@/sources/text";
import { leftOut } from "@/sources/titles";

import { DEFAULT_DAYS } from "./defaults";
import { notesFor } from "./left-out";

// The Jobs list. A search's fine filters (words to leave out, cities, remote
// only) are applied here, so changing them also changes what was found before.

// A form's "all" choice comes as "any".
const one = (value: unknown) => {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return first === "any" ? undefined : first;
};
/** A filter that may be given many times, such as `source=DOU&source=DJINNI`; unknown values are dropped. */
const many = <T extends string>(values: readonly T[]) =>
  z.preprocess((value) => (Array.isArray(value) ? value : value === undefined ? [] : [value]).filter((entry): entry is T => values.includes(entry as T)), z.array(z.enum(values as [T, ...T[]])));

export const filtersSchema = z.object({
  id: z.preprocess(one, z.string().max(40).optional()).catch(undefined),
  q: z.preprocess(one, z.string().trim().max(100).default("")).catch(""),
  status: z.preprocess(one, z.enum([...Object.values(PostingStatus), "LEFT_OUT"]).default("INBOX")).catch("INBOX"),
  source: many(Object.values(Source)).catch([]),
  search: z.preprocess(one, z.string().max(40).optional()).catch(undefined),
  remote: z.preprocess(one, z.literal("1").optional()).catch(undefined),
  fresh: z.preprocess(one, z.literal("1").optional()).catch(undefined),
  days: z.preprocess(one, z.enum(["1", "7", "30", "90", "all"]).default(DEFAULT_DAYS)).catch(DEFAULT_DAYS),
  sort: z.preprocess(one, z.literal("fit").optional()).catch(undefined),
  show: z.preprocess(one, z.coerce.number().int().min(50).max(2000).default(50)).catch(50),
});
export type Filters = z.output<typeof filtersSchema>;

type SearchFilters = { id: string; excludeWords: string[]; excludeCompanies: string[]; cities: string[]; remoteOnly: boolean; languages: string[]; excludeLanguages: string[] };

/** Decided on by hand, so a search's left-out words don't hide them. */
const KEPT: Prisma.PostingWhereInput[] = [{ keepAnyway: true }, { status: { not: "INBOX" } }, { application: { isNot: null } }, { sources: { some: { source: "MANUAL" } } }];

/** Postings with one of a search's left-out words in the title, or whose text asks for such a technology. Null when it has no words. */
function hasLeftOut(search: SearchFilters): Prisma.PostingWhereInput | null {
  const inTitle = search.excludeWords.map(leftOut).filter((words) => words.length > 0).map((words) => ({ titleWords: { hasEvery: words } }));
  const technologies = [...new Set(search.excludeWords.flatMap((word) => technologyOf(word) ?? []))];
  const all: Prisma.PostingWhereInput[] = [...inTitle, ...(technologies.length > 0 ? [{ mentions: { some: { hides: true, technology: { in: technologies } } } }] : [])];
  return all.length > 0 ? { OR: all } : null;
}

/** Postings a search found that also pass its fine filters. What a posting doesn't say isn't held against it. */
function fitsSearch(search: SearchFilters): Prisma.PostingWhereInput {
  const out = hasLeftOut(search);
  return out ? { AND: [fitsRest(search), { OR: [...KEPT, { NOT: out }] }] } : fitsRest(search);
}

/** Postings only the left-out words hide: of one search, or of every search that found them. */
function leftOutOf(chosen: SearchFilters[], all: SearchFilters[]): Prisma.PostingWhereInput {
  const some = chosen.flatMap((search) => { const out = hasLeftOut(search); return out ? [{ AND: [fitsRest(search), out] }] : []; });
  return { AND: [{ OR: some }, { NOT: { OR: KEPT } }, ...(chosen === all ? [{ NOT: { OR: all.map(fitsSearch) } }] : [])] };
}

/** A search's filters other than its left-out words. Never null in SQL, as the opposite is asked for too. */
function fitsRest(search: SearchFilters): Prisma.PostingWhereInput {
  const cities = cityKeys(search.cities);
  return {
    searches: { some: { id: search.id } },
    AND: [
      ...(search.excludeCompanies.length > 0 ? [{ companyKey: { notIn: search.excludeCompanies.map(companyKey).filter(Boolean) } }] : []),
      ...(cities.length > 0 ? [{ OR: [{ cities: { hasSome: cities } }, { cities: { isEmpty: true } }, { AND: [{ remote: { not: null } }, { remote: true }] }] }] : []),
      ...(search.remoteOnly ? [{ OR: [{ remote: true }, { remote: null }] }] : []),
      // A posting whose language can't be told (or isn't checked yet) is kept.
      ...(search.languages.length > 0 ? [{ OR: [{ language: { in: [...search.languages, ""] } }, { language: null }] }] : []),
      ...(search.excludeLanguages.length > 0 ? [{ OR: [{ language: { notIn: search.excludeLanguages } }, { language: null }] }] : []),
    ],
  };
}

/** How many postings one press of the button scores, so it can't use up the plan's limit at once. */
export const SCORE_BATCH = 20;

type Member = { complete: boolean; scoredAt: Date | null; application: { id: string } | null };

/** The posting that stands for its group: the one applied to, else the last one scored, else the first with its full text. */
function faceOf<T extends Member>(members: T[]): T {
  const scored = members.filter((one) => one.scoredAt).sort((a, b) => b.scoredAt!.getTime() - a.scoredAt!.getTime());
  return members.find((one) => one.application) ?? scored[0] ?? members.find((one) => one.complete) ?? members[0];
}

/** One posting of each shown group without a score, or with one older than the profile, newest first. */
export async function toScore(filters: Filters): Promise<string[]> {
  if (filters.status === "LEFT_OUT") return [];
  const [{ where }, profile, jobs, scored] = await Promise.all([
    whereFor(filters),
    db.profile.findUnique({ where: { id: 1 }, select: { updatedAt: true } }),
    db.job.findMany({ where: { type: { in: ["read-posting", "match-posting"] }, status: { in: ["QUEUED", "RUNNING"] } }, select: { key: true } }),
    db.posting.findMany({ where: { scoredAt: { not: null } }, select: { groupKey: true, scoredAt: true } }),
  ]);
  const waiting = await db.posting.findMany({ where: { id: { in: jobs.flatMap((job) => job.key?.split(":")[1] ?? []) } }, select: { groupKey: true } });
  const done = new Set([...waiting, ...scored.filter((one) => !profile || one.scoredAt! >= profile.updatedAt)].map((one) => one.groupKey));
  const found = await db.posting.findMany({ where: { AND: [where, { groupKey: { notIn: [...done] } }] }, orderBy: NEWEST, select: { id: true, groupKey: true, complete: true, scoredAt: true, application: { select: { id: true } } } });
  return [...Map.groupBy(found, (one) => one.groupKey).values()].slice(0, SCORE_BATCH).map((members) => faceOf(members).id);
}

/** Posted since a day; a posting that doesn't say counts from when it was found. */
function postedSince(day: string | null): Prisma.PostingWhereInput {
  if (!day) return {};
  const gte = new Date(`${day}T00:00:00`);
  return { OR: [{ postedAt: { gte } }, { postedAt: null, createdAt: { gte } }] };
}

/** Posted in the last 24 hours. Indeed gives only the day, so yesterday's count there. */
function postedLately(now = Date.now()): Prisma.PostingWhereInput {
  const gte = new Date(now - 86_400_000);
  const day = new Date(`${gte.toISOString().slice(0, 10)}T00:00:00Z`);
  return { OR: [{ postedAt: { gte } }, { postedAt: null, createdAt: { gte } }, { postedAt: { gte: day }, sources: { some: { source: "INDEED" } } }] };
}

/** The day of every posting (a group counts once) the searches let through since a day, also ones already decided on. */
export async function postedDays(since: string | null): Promise<string[]> {
  const searches = await db.savedSearch.findMany();
  const found = await db.posting.findMany({
    where: { AND: [{ OR: [{ searches: { none: {} } }, ...searches.map(fitsSearch)] }, postedSince(since)] },
    orderBy: { createdAt: "asc" }, distinct: ["groupKey"], select: { postedAt: true, createdAt: true },
  });
  return found.map((posting) => today(posting.postedAt ?? posting.createdAt));
}

const NEWEST: Prisma.PostingOrderByWithRelationInput[] = [{ postedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }];

async function whereFor(filters: Filters) {
  const searches = await db.savedSearch.findMany({ orderBy: { createdAt: "asc" } });
  const chosen = searches.find((search) => search.id === filters.search);
  const leftOutTab = filters.status === "LEFT_OUT";
  const status = leftOutTab ? "INBOX" : filters.status as PostingStatus;
  // Saved and dismissed postings were decided on by hand, so searches don't hide them.
  const scope: Prisma.PostingWhereInput = leftOutTab ? leftOutOf(chosen ? [chosen] : searches, searches) : chosen ? fitsSearch(chosen) : filters.status === "INBOX" ? { OR: [{ searches: { none: {} } }, ...searches.map(fitsSearch)] } : {};
  const where: Prisma.PostingWhereInput = {
    status,
    AND: [
      scope,
      filters.q ? { OR: (["title", "company", "description"] as const).map((field) => ({ [field]: { contains: filters.q, mode: "insensitive" } })) } : {},
      filters.source.length > 0 ? { sources: { some: { source: { in: filters.source } } } } : {},
      filters.remote ? { remote: true } : {},
      filters.fresh ? { seenAt: null } : {},
      // A closed posting leaves the inbox; one saved or applied to stays where it is.
      status === "INBOX" ? { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } : {},
      filters.days === "1" ? postedLately() : postedSince(periodStart(filters.days)),
    ],
  };
  return { searches, where };
}

/** The left-out words that matter to a posting: the chosen search's, or those of all that found it. */
export const wordsOf = (searches: { id: string; excludeWords: string[] }[], filters: Filters) =>
  searches.filter((search) => !searches.some((entry) => entry.id === filters.search) || search.id === filters.search).flatMap((search) => search.excludeWords);

const CARD = { omit: { description: true, requirements: true, scoreLines: true }, include: { sources: true, mentions: true, searches: { select: { id: true, excludeWords: true } } } } satisfies Prisma.PostingDefaultArgs;

/** The list, with one posting standing for each group and the others that pass the filters in `more`. */
export async function listPostings(filters: Filters) {
  const { searches, where } = await whereFor(filters);
  const [groups, firsts] = await Promise.all([
    db.posting.groupBy({ by: ["groupKey"], where }),
    db.posting.findMany({ where, orderBy: filters.sort ? [{ score: { sort: "desc", nulls: "last" } }, ...NEWEST] : NEWEST, take: filters.show, distinct: ["groupKey"], ...CARD }),
  ]);
  const members = Map.groupBy(
    await db.posting.findMany({ where: { AND: [where, { groupKey: { in: firsts.map((posting) => posting.groupKey) } }] }, orderBy: NEWEST, select: { id: true, title: true, cities: true, groupKey: true, complete: true, scoredAt: true, application: { select: { id: true } } } }),
    (posting) => posting.groupKey,
  );
  // A group keeps the place of its first posting, whichever one stands for it.
  const faces = firsts.map((first) => faceOf(members.get(first.groupKey) ?? [{ ...first, application: null }]).id);
  const others = await db.posting.findMany({ where: { id: { in: faces.filter((id, at) => id !== firsts[at].id) } }, ...CARD });
  const postings = firsts.map((first, at) => {
    const posting = others.find((other) => other.id === faces[at]) ?? first;
    return { ...posting, notes: notesFor(posting, wordsOf(posting.searches, filters)), more: (members.get(posting.groupKey) ?? []).filter((other) => other.id !== posting.id) };
  });
  return { searches, total: groups.length, postings };
}
