import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { OnOpen, Refresher } from "@/components/live";
import { SCORE_TYPES, scoreKeys } from "@/ai/score";
import { db } from "@/db/client";
import { canScore } from "@/domain/fit";
import { loadProfile } from "@/domain/load-profile";
import { PERIODS } from "@/applications/stats";
import { STATUS_LABELS } from "@/applications/status";
import { dayText, moreText, salaryText } from "@/postings/format";
import { notesFor } from "@/postings/left-out";
import { filtersSchema, listPostings, toScore, wordsOf, type Filters } from "@/postings/query";
import { SEARCHABLE, SOURCE_LABELS, type Searchable } from "@/sources/labels";
import { Button } from "@/components/ui/button";
import { LinkTabs } from "@/components/link-tabs";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

import { apply } from "../apply/actions";
import { cancelScoring, markSeen, scoreShown, setStatus } from "./actions";
import { JobFilters } from "./filters";
import { Fit } from "./fit";
import { Group } from "./group";
import { hrefWith, LAST_FILTERS, namesFilters } from "./href";
import { LeftOut } from "./left-out";

export const metadata: Metadata = { title: "Jobs" };

const TABS = [["INBOX", "Inbox"], ["SAVED", "Saved"], ["DISMISSED", "Dismissed"], ["LEFT_OUT", "Left out"]] as const;

/** Whether a posting is past the end date its site gave. */
const closed = (expiresAt: Date | null) => expiresAt !== null && expiresAt.getTime() < Date.now();

/** The address with the filters last chosen; a search deleted since is left out. */
async function withLast({ id, status, show }: Filters, last: string): Promise<string> {
  const kept = new URLSearchParams(last);
  const filters = filtersSchema.parse({ ...Object.fromEntries(kept), source: kept.getAll("source") });
  const search = filters.search && (await db.savedSearch.count({ where: { id: filters.search } })) > 0 ? filters.search : undefined;
  return hrefWith({ ...filters, id, status, show, search }, {});
}

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const params = await searchParams;
  const last = namesFilters(params) ? undefined : (await cookies()).get(LAST_FILTERS)?.value;
  if (last) redirect(await withLast(filtersSchema.parse(params), last));
  const filters = filtersSchema.parse(params);
  const [{ searches, total, postings }, open, working, scoring, profile, profileRow, unscored, scoreJob] = await Promise.all([
    listPostings(filters),
    filters.id ? db.posting.findUnique({ where: { id: filters.id }, include: { sources: { orderBy: { firstSeen: "asc" } }, searches: { select: { id: true, name: true, excludeWords: true } }, mentions: true, application: { select: { id: true, status: true } } } }) : null,
    db.job.count({ where: { type: "collect", status: { in: ["QUEUED", "RUNNING"] } } }),
    db.job.findMany({ where: { type: { in: SCORE_TYPES }, status: { in: ["QUEUED", "RUNNING"] } }, select: { notBefore: true, error: true } }),
    loadProfile(),
    db.profile.findUnique({ where: { id: 1 }, select: { updatedAt: true } }),
    toScore(filters),
    filters.id ? db.job.findFirst({ where: { key: { in: scoreKeys(filters.id) } }, orderBy: { createdAt: "desc" } }) : null,
  ]);
  const group = open ? await db.posting.findMany({ where: { groupKey: open.groupKey, id: { not: open.id } }, orderBy: [{ postedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], select: { id: true, title: true, place: true, remote: true, expiresAt: true, salaryMin: true, salaryMax: true, salaryCurrency: true, salaryPeriod: true, salaryApprox: true, sources: { select: { source: true } }, application: { select: { status: true } } } }) : [];
  const applied = open?.application ? undefined : group.find((other) => other.application);
  const notes = open ? notesFor(open, wordsOf(open.searches, filters)) : [];
  // Only a posting still in the inbox, not applied to or added by hand, can be hidden by words.
  const ruled = open !== null && open.status === "INBOX" && !open.application && !open.sources.some((source) => source.source === "MANUAL");
  const left = (words: string[]) => open !== null && notesFor(open, words).some((note) => note.hides);
  const hidden = ruled && !open.keepAnyway && (filters.status === "LEFT_OUT" || filters.search ? notes.some((note) => note.hides) : open.searches.length > 0 && open.searches.every((search) => left(search.excludeWords)));
  const ready = canScore(profile);
  const paused = scoring.find((job) => job.notBefore);
  const outdated = (scoredAt: Date | null) => Boolean(scoredAt && profileRow && scoredAt < profileRow.updatedAt);

  return (
    // On wide screens the page fills the window, and the list and the posting scroll each on their own.
    <div className="flex flex-col gap-4 lg:h-[calc(100dvh-3rem)]">
      <Refresher active={working > 0 || scoring.length > 0} />
      {total > 0 && !open && <h1 className="sr-only">Jobs</h1>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LinkTabs label="Status" tabs={TABS.map(([status, label]) => ({ href: hrefWith(filters, { status, id: undefined, show: 50 }), label, active: filters.status === status }))} />
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          {working > 0 && <span role="status">Looking for new postings…</span>}
          {scoring.length > 0 && <span role="status">{paused ? paused.error : `Scoring: ${scoring.length} left`}</span>}
          {scoring.length > 0 && <form action={cancelScoring}><Button variant="outline">Stop</Button></form>}
          {ready && scoring.length === 0 && unscored.length > 0 && <form action={scoreShown.bind(null, filters)}><Button variant="outline">Score {unscored.length} newest</Button></form>}
        </div>
      </div>

      <JobFilters
        filters={filters} total={total} searches={searches.map((search) => [search.id, search.name] as const)}
        sites={Object.entries(SOURCE_LABELS).filter(([source]) => source === "MANUAL" || SEARCHABLE.includes(source as Searchable))}
        periods={[["1", "Last 24 hours"], ...PERIODS.filter(([days]) => days !== "all")]}
      />

      {total === 0 && !open ? (
        <Card className="gap-0 p-8">
          <h1 className="font-medium">{searches.length === 0 ? "No searches yet" : "Nothing here"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {searches.length === 0 ? <>Create a search and postings from your sites will come in by themselves. <Link className="link" href="/searches/new">Create a search</Link></> : filters.status === "LEFT_OUT" ? "Postings hidden by a search’s “Leave out words” come here, with the reason." : "Try fewer filters, or wait for the next check."}
          </p>
        </Card>
      ) : (
        <div className="grid items-start gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
          <div className={`relative lg:max-h-full lg:overflow-y-auto lg:rounded-xl ${open ? "max-lg:hidden" : ""}`}>
            <Card className="gap-0 overflow-hidden py-0"><ul className="divide-y">
              {postings.map((posting) => {
                const chosen = posting.id === filters.id || posting.more.some((other) => other.id === filters.id);
                return <li key={posting.id}>
                  <Link href={hrefWith(filters, { id: posting.id })} scroll={false} aria-current={chosen ? "true" : undefined} className={`block px-4 py-3 ${chosen ? "bg-accent" : "hover:bg-muted"}`}>
                    <span className="flex items-baseline justify-between gap-3">
                      <span className={posting.seenAt ? "" : "font-semibold"}>{posting.title}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {closed(posting.expiresAt) && <Badge variant="outline" className="text-muted-foreground">Expired</Badge>}
                        {!posting.seenAt && <Badge variant="secondary">New</Badge>}
                        {posting.score !== null && <Badge variant="outline" className={`tabular-nums ${outdated(posting.scoredAt) ? "text-muted-foreground" : ""}`} title={outdated(posting.scoredAt) ? "Fit, from before your profile changed" : "Fit, out of 100"}>{posting.score}<span className="sr-only"> of 100</span></Badge>}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{[posting.company, posting.remote ? "Remote" : posting.place].filter(Boolean).join(", ") || "Company not given"}</span>
                    {filters.status === "LEFT_OUT" ? <span className="mt-0.5 block text-sm">{posting.notes.filter((note) => note.hides).map((note) => `${note.name}: ${note.why.charAt(0).toLowerCase()}${note.why.slice(1)}`).join("; ")}</span>
                      : filters.status === "INBOX" && posting.notes.length > 0 && <span className="mt-1 block"><Badge variant="outline" className="max-w-full whitespace-normal">Mentions {posting.notes.map((note) => note.name).join(", ")}</Badge></span>}
                    {posting.more.length > 0 && <span className="mt-0.5 block text-sm text-muted-foreground">{moreText(posting, posting.more)}</span>}
                    <span className="mt-0.5 flex justify-between gap-3 text-xs text-muted-foreground">
                      <span>{[...new Set(posting.sources.map((source) => SOURCE_LABELS[source.source]))].join(", ")}{salaryText(posting) && ` · ${salaryText(posting)}`}</span>
                      {posting.postedAt && <time className="shrink-0" dateTime={posting.postedAt.toISOString()}>{dayText(posting.postedAt)}</time>}
                    </span>
                  </Link>
                </li>;
              })}
            </ul></Card>
            {total > postings.length && <Button asChild variant="outline" className="mt-3"><Link scroll={false} href={hrefWith(filters, { show: filters.show + 50 })}>Show more</Link></Button>}
          </div>

          {open ? (
            <Card key={open.id} className="relative block p-6 lg:max-h-full lg:overflow-y-auto"><article>
              <OnOpen action={markSeen.bind(null, open.id)} />
              <Link className="link mb-3 inline-block text-sm lg:hidden" href={hrefWith(filters, { id: undefined })}>Back to the list</Link>
              <h1 className="text-xl font-semibold text-balance">{open.title}</h1>
              <p className="mt-1 text-muted-foreground">{[open.company, open.place, open.remote ? "Remote" : ""].filter((part, index, all) => part && all.indexOf(part) === index).join(" · ")}</p>
              {salaryText(open) && <p className="mt-1 font-medium">{salaryText(open)}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {open.application ? <Button asChild><Link href={`/apply/${open.id}`}>{open.application.status === "DRAFT" ? "Continue applying" : `Application: ${STATUS_LABELS[open.application.status]}`}</Link></Button> : <form action={apply.bind(null, open.id)}><Button>Apply</Button></form>}
                {open.status !== "SAVED" && <form action={setStatus.bind(null, open.id, "SAVED")}><Button variant="outline">Save</Button></form>}
                {open.status !== "DISMISSED" && <form action={setStatus.bind(null, open.id, "DISMISSED")}><Button variant="outline">Dismiss</Button></form>}
                {open.status !== "INBOX" && <form action={setStatus.bind(null, open.id, "INBOX")}><Button variant="outline">Move to inbox</Button></form>}
              </div>
              {applied && <p className="mt-4 text-sm">You already have an application for this job: <Link className="link" href={`/apply/${applied.id}`}>{[applied.title, applied.place].filter(Boolean).join(", ")}</Link></p>}
              <ul className="mt-4 space-y-1 text-sm">
                {open.sources.filter((source, index, all) => all.findIndex((entry) => entry.source === source.source) === index).map((source) => (
                  <li key={source.id}>
                    {source.url ? <a className="link" href={source.url} target="_blank" rel="noreferrer">{source.source === "MANUAL" ? "Open on its site" : source.source === "INDEED" && !/^https?:\/\/([\w-]+\.)*indeed\.com\//.test(source.url) ? "Open the employer’s page, found on Indeed" : `Open on ${SOURCE_LABELS[source.source]}`}</a> : SOURCE_LABELS[source.source]}
                    <span className="text-muted-foreground"> · last seen {dayText(source.lastSeen)}{(() => { const times = open.sources.filter((entry) => entry.source === source.source).length; return times > 1 ? ` · posted there ${times} times` : ""; })()}</span>
                  </li>
                ))}
              </ul>
              {open.searches.length > 0 && <p className="mt-1 text-sm text-muted-foreground">Found by {open.searches.map((search) => search.name).join(", ")}</p>}
              {closed(open.expiresAt) ? <p className="mt-4 text-sm text-warning">This posting closed on {dayText(open.expiresAt!)}.</p> : !open.complete && <p className="mt-4 text-sm text-warning">The site gave only part of this posting. Open it there for the rest.</p>}
              <LeftOut id={open.id} notes={notes} hidden={hidden} kept={ruled && open.keepAnyway && notes.some((note) => note.hides)} />
              <Group postings={group} filters={filters} />
              <Fit posting={open} ready={ready} outdated={outdated(open.scoredAt)} job={scoreJob} />
              {open.description && <div className="mt-5 max-w-[70ch] border-t border-border pt-5 text-[15px] leading-relaxed break-words whitespace-pre-line">{open.description}</div>}
            </article></Card>
          ) : (
            <p className="rounded-xl border border-dashed p-8 text-sm text-muted-foreground max-lg:hidden">Choose a posting to read it.</p>
          )}
        </div>
      )}
    </div>
  );
}
