import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Refresher } from "@/components/live";
import { db } from "@/db/client";
import { timeText } from "@/postings/format";
import { loadSettings } from "@/ai/settings";
import { requestsFor } from "@/sources/collect";
import { BOARDS, EXPERIENCE_LABELS, hourText, KEY_NAMES, names, PAID, SOURCE_LABELS, type Searchable } from "@/sources/labels";
import { regionName } from "@/sources/paid";
import { lockedSources } from "@/sources/ready";
import { LANGUAGES, type Language } from "@/sources/language";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

import { runNow, setEnabled } from "./actions";
import { Quotas, QuotasLoading } from "./quotas";

export const metadata: Metadata = { title: "Searches" };
export const dynamic = "force-dynamic";

/** "120 postings found, 14 duplicates" */
function foundText(jobs: number, postings: number): string {
  const copies = postings - jobs;
  return `${jobs} ${jobs === 1 ? "posting" : "postings"} found${copies > 0 ? `, ${copies} ${copies === 1 ? "duplicate" : "duplicates"}` : ""}`;
}

export default async function SearchesPage() {
  const [searches, jobs, settings] = await Promise.all([
    db.savedSearch.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { postings: true } } } }),
    db.job.findMany({ where: { type: "collect", status: { in: ["QUEUED", "RUNNING"] } }, select: { key: true } }),
    loadSettings(),
  ]);
  const runs = await db.sourceRun.findMany({ where: { searchId: { in: searches.map((search) => search.id) }, finishedAt: { not: null } }, orderBy: { startedAt: "desc" }, distinct: ["searchId", "source"] });
  // A job counts once, however many times it was posted.
  const jobsFound = new Map(await Promise.all(searches.map(async ({ id }) => [id, (await db.posting.groupBy({ by: ["groupKey"], where: { searches: { some: { id } } } })).length] as const)));
  const locked = lockedSources();
  const active = new Set(jobs.map((job) => job.key));

  return (
    <div className="space-y-5">
      <Refresher active={jobs.length > 0} />
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Searches</h1>
          <p className="mt-1 text-sm text-muted-foreground">{names(BOARDS)} are checked every few hours while the app runs; {names(PAID)} each day at {hourText(settings.linkedinHour)} (<Link className="underline underline-offset-2" href="/settings">change</Link>).</p>
        </div>
        <Button asChild className="shrink-0"><Link href="/searches/new">New search</Link></Button>
      </div>
      {PAID.some((source) => !locked.includes(source)) && <Suspense fallback={<QuotasLoading />}><Quotas /></Suspense>}
      {searches.length === 0 && <Card className="p-8 text-sm text-muted-foreground">No searches yet. Create one and its postings appear in Jobs.</Card>}
      {searches.map((search) => (
        <Card key={search.id} className="gap-0 py-0">
          <div className="flex flex-wrap items-start justify-between gap-3 p-5">
            <div>
              <h2 className="font-medium"><Link className="hover:underline" href={`/jobs?search=${search.id}`}>{search.name}</Link>{!search.enabled && <Badge variant="outline" className="ml-2 align-middle">Paused</Badge>}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{[search.titles.join(", ") || "No job titles yet: edit the search to add them", search.remoteOnly && "remote only", search.cities.join(", "), search.excludeWords.length > 0 && `without ${search.excludeWords.join(", ")}`, search.excludeCompanies.length > 0 && `not from ${search.excludeCompanies.join(", ")}`, search.languages.length > 0 && `in ${search.languages.map((code) => LANGUAGES[code as Language] ?? code).join(" or ")}`, search.excludeLanguages.length > 0 && `not in ${search.excludeLanguages.map((code) => LANGUAGES[code as Language] ?? code).join(", ")}`].filter(Boolean).join(" · ")}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{foundText(jobsFound.get(search.id) ?? 0, search._count.postings)}</p>
            </div>
            <div className="flex gap-2">
              <form action={setEnabled.bind(null, search.id, !search.enabled)}><Button variant="outline">{search.enabled ? "Pause" : "Resume"}</Button></form>
              <Button asChild variant="outline"><Link href={`/searches/${search.id}`}>Edit</Link></Button>
            </div>
          </div>
          {[BOARDS, PAID].map((kind) => kind.filter((source) => search.sources.includes(source))).filter((sources) => sources.length > 0).map((sources) => {
            const paid = PAID.includes(sources[0]);
            const checking = (source: Searchable) => active.has(`collect:${search.id}:${source}`);
            return (
              <section key={sources[0]} aria-label={`${names(sources)}, for ${search.name}`} className="border-t text-sm">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-muted/50 px-5 py-3">
                  <div>
                    <h3 className="font-medium">{names(sources)}</h3>
                    <p className="text-muted-foreground">{paid ? `Once a day at ${hourText(settings.linkedinHour)}. Every check uses your monthly quota.` : "Free, every 4 hours."}</p>
                  </div>
                  {!paid && <form action={runNow.bind(null, search.id, null)}><Button size="sm" variant="outline" disabled={sources.every(checking)}>Check now<span className="sr-only"> on {names(sources)}</span></Button></form>}
                </div>
                <ul className="divide-y border-t">
                  {sources.map((source) => {
                    const run = runs.find((entry) => entry.searchId === search.id && entry.source === source);
                    const busy = checking(source);
                    const noKey = locked.includes(source);
                    // The settings only this site uses; what all share is said above.
                    const own = paid
                      ? ["by job titles", (source === "INDEED" ? search.indeedMaxAgeHours : search.maxAgeHours) ? `last ${source === "INDEED" ? search.indeedMaxAgeHours : search.maxAgeHours} hours` : "since the last check", regionName(search.country)]
                      : [requestsFor(search, source)[0]?.by === "technology" ? `by technologies: ${search.keywords.join(", ")}` : "by job titles", search.experience.map((level) => EXPERIENCE_LABELS[level]).join(", ")];
                    return (
                      <li key={source} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-2.5">
                        <span className="w-full sm:w-72">{SOURCE_LABELS[source]}<span className="block text-xs text-muted-foreground">{own.filter(Boolean).join(" · ")}</span></span>
                        <span className="text-muted-foreground tabular-nums">{noKey ? `Needs ${KEY_NAMES[source]}` : busy ? "Checking…" : run ? `${timeText(run.startedAt)}: ${run.found} found, ${run.added} new${run.duplicates === null ? "" : `, ${run.duplicates} ${run.duplicates === 1 ? "duplicate" : "duplicates"}`}` : "Not checked yet"}</span>
                        {paid && !noKey && <form className="ml-auto" action={runNow.bind(null, search.id, source)}><Button size="sm" variant="outline" disabled={busy}>Check {SOURCE_LABELS[source]}</Button></form>}
                        {!busy && run?.error && <span className="basis-full text-destructive">{run.error}</span>}
                        {!busy && run?.warning && <span className="basis-full text-warning">{run.warning}</span>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </Card>
      ))}
    </div>
  );
}
