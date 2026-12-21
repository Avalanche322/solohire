import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";

import { buckets, countIn, funnel, isWaiting, PERIODS, periodStart, stuck, trace, waitedDays, type Bucket } from "@/applications/stats";
import { dayFrom, dayLabel, STATUS_LABELS, today } from "@/applications/status";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { dayText } from "@/postings/format";
import { filtersSchema, listPostings, postedDays } from "@/postings/query";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { clearReminder } from "./applications/actions";
import { TimeChart } from "./overview/chart";
import { PeriodSwitch } from "./overview/period";

export const metadata: Metadata = { title: "Dashboard" };

const periodSchema = z.enum(PERIODS.map(([value]) => value)).catch("30");
const days = (count: number) => count === 0 ? "under a day" : `${count} ${count === 1 ? "day" : "days"}`;
const short = (day: string) => dayFrom(day)!.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const rangeText = ({ from, to }: Bucket) => (from === to ? short(from) : `${short(from)} – ${short(to)}`);

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const period = periodSchema.parse((await searchParams).period);
  const now = today();
  const start = periodStart(period);
  const [suggested, posted, rows, profile] = await Promise.all([
    listPostings(filtersSchema.parse({ sort: "fit", days: period })),
    postedDays(start),
    db.application.findMany({ include: { posting: { select: { title: true, company: true } }, events: { orderBy: { createdAt: "asc" }, select: { status: true, on: true } } } }),
    db.profile.count(),
  ]);

  const every = rows.filter((row) => row.events.length > 0).map((row) => ({ ...row, trace: trace(row.events) }));
  const inPeriod = (day: string) => start === null || day >= start;
  const ours = every.filter((row) => inPeriod(row.trace.day));
  const traces = ours.map((row) => row.trace);
  const stages = funnel(traces);
  const sent = stages[0].count;
  const rejected = traces.filter((entry) => entry.sent && entry.status === "REJECTED").length;
  const still = stuck(traces, now);
  const longest = ours.filter((row) => isWaiting(row.trace)).sort((a, b) => waitedDays(b.trace, now) - waitedDays(a.trace, now)).slice(0, 5);

  const forward = every.flatMap((row) => row.trace.forward).filter(inPeriod);
  const refused = every.flatMap((row) => row.trace.rejected).filter(inPeriod);
  const sentDays = traces.filter((entry) => entry.sent).map((entry) => entry.day);
  const { unit, list } = buckets(start ?? [...posted, ...sentDays, ...forward, ...refused, now].sort()[0], now);
  const points = (first: string[], second?: string[]) => {
    const [a, b] = [countIn(list, first), second && countIn(list, second)];
    return list.map((bucket, index) => ({ label: unit === "month" ? dayFrom(bucket.from)!.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }) : short(bucket.from), range: rangeText(bucket), first: a[index], ...(b ? { second: b[index] } : {}) }));
  };

  const reminders = every.filter((row) => row.remindOn).sort((a, b) => a.remindOn!.getTime() - b.remindOn!.getTime());
  const due = reminders.filter((row) => row.remindOn! <= dayFrom(now)!);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>

      {(suggested.searches.length === 0 || profile === 0) && (
        <Card className="p-5 text-sm text-muted-foreground"><p>
          To get started, {profile === 0 && <><Link className="link" href="/profile">fill in your profile</Link>{suggested.searches.length === 0 && " and "}</>}{suggested.searches.length === 0 && <Link className="link" href="/searches/new">create a search</Link>}.
        </p></Card>
      )}

      {due.length > 0 && (
        <Card className="gap-0 py-0"><section aria-label="To do today">
          <ul className="divide-y text-sm">
            {due.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-4 px-5 py-2.5">
                <p className="min-w-0"><span className="font-medium text-warning">{dayLabel(row.remindOn!)}</span> <Link className="font-medium hover:underline" href={`/apply/${row.postingId}`}>{row.remindText || "Reminder"}</Link> <span className="text-muted-foreground">{[row.posting.title, row.posting.company].filter(Boolean).join(", ")}</span></p>
                <form action={clearReminder.bind(null, row.id)}><Button variant="outline" size="sm">Done</Button></form>
              </li>
            ))}
          </ul>
        </section></Card>
      )}

      <PeriodSwitch period={period} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="gap-5 py-5">
          <CardHeader className="gap-1 px-5">
            <CardTitle><h2>Your funnel</h2></CardTitle>
            <CardDescription>{sent === 0 ? "How far the applications you send get" : `${rejected} of ${sent} rejected so far`}</CardDescription>
          </CardHeader>
          <CardContent className="px-5">
            {sent === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing sent in this period. Start an application from a posting in <Link className="link" href="/jobs">Jobs</Link>, then move it to Sent.</p>
            ) : (
              <Table>
                <TableHeader className="sr-only"><TableRow><TableHead>Stage</TableHead><TableHead>Share</TableHead><TableHead>Applications</TableHead><TableHead>Share of sent</TableHead></TableRow></TableHeader>
                <TableBody>
                  {stages.map((stage) => (
                    <TableRow key={stage.status} className="border-0 hover:bg-transparent">
                      <TableHead scope="row" className="w-24 pl-0 font-normal">{STATUS_LABELS[stage.status]}</TableHead>
                      <TableCell className="w-full py-2.5" aria-hidden="true"><div className="h-6 rounded-r bg-muted"><div className="h-6 rounded-r bg-chart-1" style={{ width: `${stage.share}%` }} /></div></TableCell>
                      <TableCell className="text-right text-lg font-semibold tabular-nums">{stage.count}</TableCell>
                      <TableCell className="pr-0 text-right text-muted-foreground tabular-nums">{stage.share}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="gap-3 py-5">
          <CardHeader className="gap-1 px-5">
            <CardTitle><h2>Suggested</h2></CardTitle>
            <CardDescription>{suggested.total} new {suggested.total === 1 ? "position" : "positions"} in your inbox</CardDescription>
            {suggested.total > 0 && <CardAction><Button asChild variant="outline" size="sm"><Link href={`/jobs?sort=fit${period === "all" ? "" : `&days=${period}`}`}>See all</Link></Button></CardAction>}
          </CardHeader>
          <CardContent className="px-5">
            {suggested.total === 0 ? <p className="text-sm text-muted-foreground">Nothing new in this period.</p> : (
              <ul className="divide-y text-sm">
                {suggested.postings.slice(0, 5).map((posting) => (
                  <li key={posting.id} className="flex items-baseline justify-between gap-4 py-2">
                    <div className="min-w-0">
                      <Link className="line-clamp-1 font-medium hover:underline" href={`/jobs?id=${posting.id}`}>{posting.title}</Link>
                      <p className="line-clamp-1 text-muted-foreground">{posting.company || "Company not given"}</p>
                    </div>
                    {posting.score !== null ? <Badge variant="outline" className="shrink-0 tabular-nums">Fit {posting.score}</Badge> : <span className="shrink-0 text-muted-foreground">{posting.postedAt && dayText(posting.postedAt)}</span>}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <section aria-label={`By ${unit}`} className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <TimeChart title={`Sent by ${unit}`} total={`${sent} sent`} names={["Sent"]} points={points(sentDays)} empty="Nothing sent in this period." />
        <TimeChart title={`Answers by ${unit}`} total={`${forward.length} moved forward, ${refused.length} rejected, also of those sent earlier`} names={["Moved forward", "Rejected"]} points={points(forward, refused)} empty="No answers in this period." />
        <TimeChart title={`New positions by ${unit}`} total={`${posted.length} posted in this period`} names={["New positions"]} points={points(posted)} empty="No new positions in this period." />
      </section>

      <Card className="gap-4 py-5">
        <CardHeader className="gap-1 px-5">
          <CardTitle><h2>Where things are stuck</h2></CardTitle>
          <CardDescription>{still.most ? `Most are waiting at ${STATUS_LABELS[still.most.status]}: ${still.most.waiting}, usually for ${days(still.most.days!)}` : "Applications waiting for the next step"}</CardDescription>
        </CardHeader>
        <CardContent className="px-5">
          {traces.length === 0 ? <p className="text-sm text-muted-foreground">No applications in this period.</p> : (
            <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <Table>
                <TableHeader><TableRow className="hover:bg-transparent"><TableHead className="w-20 pl-0 font-normal text-muted-foreground">Stage</TableHead><TableHead colSpan={2} className="font-normal text-muted-foreground">Waiting now</TableHead><TableHead className="text-right font-normal text-muted-foreground">Usual wait</TableHead><TableHead className="pr-0 text-right font-normal text-muted-foreground">Rejected</TableHead></TableRow></TableHeader>
                <TableBody>
                  {still.rows.map((row) => (
                    <TableRow key={row.status}>
                      <TableHead scope="row" className="pl-0 font-normal">{STATUS_LABELS[row.status]}</TableHead>
                      <TableCell className="w-full py-3" aria-hidden="true"><div className={`h-3 rounded-r ${row === still.most ? "bg-chart-1" : "bg-input"}`} style={{ width: `${still.most ? (row.waiting / still.most.waiting) * 100 : 0}%` }} /></TableCell>
                      <TableCell className="font-medium tabular-nums">{row.waiting}</TableCell>
                      <TableCell className="text-right text-muted-foreground tabular-nums">{row.days === null ? "–" : days(row.days)}</TableCell>
                      <TableCell className="pr-0 text-right text-muted-foreground tabular-nums">{row.rejected}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {longest.length > 0 && (
                <div className="text-sm">
                  <h3 className="pb-1 text-muted-foreground">Waiting longest</h3>
                  <ul className="divide-y border-t">
                    {longest.map((row) => (
                      <li key={row.id} className="flex items-baseline justify-between gap-4 py-2.5">
                        <span className="min-w-0"><Link className="line-clamp-1 font-medium hover:underline" href={`/apply/${row.postingId}`}>{row.posting.title}</Link><span className="text-muted-foreground">{[row.posting.company, STATUS_LABELS[row.status]].filter(Boolean).join(" · ")}</span></span>
                        <span className="shrink-0 tabular-nums">{days(waitedDays(row.trace, now))}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
