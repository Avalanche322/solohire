import "server-only";

import { z } from "zod";

import { db } from "@/db/client";
import { defineJob, enqueue } from "@/jobs/queue";

import { SOURCES, type SearchableSource } from "./index";
import { savePosting } from "./save";
import { PAID, SEARCHABLE } from "./labels";
import { fitsTitles } from "./titles";
import { SourceError, type JobSource, type SourceContext } from "./types";

// Reads one source for one saved search and keeps what's new.

/** Feeds are shared for an hour, so a run may have seen one this old. */
const CACHE_MS = 3_600_000;

type Run = JobSource["search"];

type Asked = { titles: string[]; keywords: string[]; byTechnology: readonly string[] };

/** What a site is asked for: the technologies on sites set to them, the titles elsewhere, and whichever there is when one list is empty. */
export function requestsFor(search: Asked, source: SearchableSource): { keyword: string; by: "title" | "technology" }[] {
  // Services that charge per posting take every title at once, so none is paid for twice.
  if (PAID.includes(source)) return search.titles.length > 0 ? [{ keyword: search.titles.join(", "), by: "title" }] : [];
  const technologies = search.keywords.map((keyword) => ({ keyword, by: "technology" as const }));
  const titles = search.titles.map((keyword) => ({ keyword, by: "title" as const }));
  if (titles.length === 0) return technologies;
  return search.byTechnology.includes(source) && technologies.length > 0 ? technologies : titles;
}

/** A site read only on another computer has no reader here. */
const readerOf = (source: SearchableSource): Run => SOURCES[source]?.search ?? (() => Promise.reject(new SourceError("This site is read only on another computer.")));

export async function collect(searchId: string, source: SearchableSource, read: Run = readerOf(source)): Promise<{ found: number; added: number }> {
  const search = await db.savedSearch.findUnique({ where: { id: searchId } });
  if (!search) return { found: 0, added: 0 };
  const before = await db.sourceRun.findFirst({ where: { searchId, source, ok: true }, orderBy: { startedAt: "desc" } });
  const run = await db.sourceRun.create({ data: { searchId, source } });

  let added = 0;
  let duplicates = 0;
  let requests = 0;
  const found = new Set<string>();
  const warnings: string[] = [];
  let failure: string | null = null;
  const fits = fitsTitles(search.titles);
  const context: SourceContext = {
    since: before ? new Date(before.startedAt.getTime() - CACHE_MS) : null,
    onRequest: (units = 1) => void (requests += units),
    have: async () => (await db.postingSource.findMany({ where: { source }, orderBy: { firstSeen: "desc" }, take: 500, select: { externalId: true } })).map((row) => row.externalId),
    async incomplete() {
      const rows = await db.postingSource.findMany({
        where: { source, posting: { complete: false, searches: { some: { id: searchId } }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } },
        orderBy: { posting: { postedAt: { sort: "desc", nulls: "last" } } }, take: 100, select: { url: true },
      });
      return rows.map((row) => row.url);
    },
    async known(externalIds) {
      const rows = await db.postingSource.findMany({ where: { source, externalId: { in: externalIds } }, select: { id: true, externalId: true, postingId: true, posting: { select: { title: true } } } });
      // Still listed, so seen again, and found by this search too if its title fits.
      await db.postingSource.updateMany({ where: { id: { in: rows.map((row) => row.id) } }, data: { lastSeen: new Date() } });
      const fitting = rows.filter((row) => fits(row.posting.title));
      if (fitting.length > 0) await db.savedSearch.update({ where: { id: searchId }, data: { postings: { connect: fitting.map((row) => ({ id: row.postingId })) } } });
      for (const row of rows) found.add(row.externalId);
      return new Set(rows.map((row) => row.externalId));
    },
  };

  try {
    for (const { keyword, by } of requestsFor(search, source)) {
      const result = await read({ keyword, by, fits, experience: search.experience, remoteOnly: search.remoteOnly, country: search.country, ...(PAID.includes(source) && { titles: search.titles, excludeWords: search.excludeWords, excludeCompanies: search.excludeCompanies, languages: search.languages, excludeLanguages: search.excludeLanguages, maxAgeHours: source === "INDEED" ? search.indeedMaxAgeHours : search.maxAgeHours }) }, context);
      warnings.push(...result.warnings);
      for (const posting of result.postings.filter((entry) => fits(entry.title))) {
        found.add(posting.externalId);
        const saved = await savePosting(source, posting, searchId);
        if (saved.added) added++;
        if (saved.duplicate) duplicates++;
      }
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : "Something went wrong.";
  }
  await db.sourceRun.updateMany({
    where: { id: run.id },
    data: { finishedAt: new Date(), ok: failure === null, error: failure, warning: warnings.join(" ").slice(0, 500) || null, found: found.size, added, duplicates, requests },
  });
  if (failure) throw new Error(failure);
  return { found: found.size, added };
}

/**
 * Takes postings whose titles no longer fit out of a search, after its titles change.
 * Only ones still in the inbox without an application: the postings themselves stay.
 */
export async function keepFitting(searchId: string): Promise<number> {
  const search = await db.savedSearch.findUnique({ where: { id: searchId }, select: { titles: true } });
  if (!search || search.titles.length === 0) return 0;
  const fits = fitsTitles(search.titles);
  const rows = await db.posting.findMany({ where: { searches: { some: { id: searchId } }, status: "INBOX", application: null }, select: { id: true, title: true } });
  const unfit = rows.filter((row) => !fits(row.title)).map((row) => ({ id: row.id }));
  if (unfit.length > 0) await db.savedSearch.update({ where: { id: searchId }, data: { postings: { disconnect: unfit } } });
  return unfit.length;
}

export const collectJob = defineJob({
  type: "collect",
  payload: z.object({ searchId: z.string(), source: z.enum(SEARCHABLE) }),
  run: ({ searchId, source }) => collect(searchId, source),
});

/** Queues a source for a search; sources run side by side, each one search at a time. */
export const collectSoon = (searchId: string, source: SearchableSource) =>
  enqueue(collectJob, { searchId, source }, { lane: `source:${source}`, key: `collect:${searchId}:${source}` });
