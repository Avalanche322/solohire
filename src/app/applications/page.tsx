import type { Metadata } from "next";
import Link from "next/link";

import { matchText } from "@/applications/board";
import { agoLabel, dayLabel, isDue } from "@/applications/status";
import { Card } from "@/components/ui/card";
import { db } from "@/db/client";
import { dayText } from "@/postings/format";

import { Board, type BoardCard } from "./board";

export const metadata: Metadata = { title: "Applications" };
export const dynamic = "force-dynamic";

/** The site's end date matters only until the application is sent. */
function deadline(status: string, expiresAt: Date | null): BoardCard["deadline"] {
  if (status !== "DRAFT" || !expiresAt) return null;
  const past = expiresAt.getTime() < Date.now();
  return { text: `${past ? "Closed" : "Apply by"} ${dayText(expiresAt)}`, past };
}

export default async function ApplicationsPage() {
  const applications = await db.application.findMany({
    include: { posting: { select: { id: true, title: true, company: true, place: true, remote: true, expiresAt: true, scoreLines: true } }, events: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  const cards = applications
    .sort((a, b) => (b.events[0]?.createdAt.getTime() ?? 0) - (a.events[0]?.createdAt.getTime() ?? 0))
    .map(({ id, status, posting, events: [last], remindOn, remindText }): BoardCard => ({
      id, status, postingId: posting.id, title: posting.title, company: posting.company,
      place: [posting.place, posting.remote && !/\bremote\b/i.test(posting.place) ? "Remote" : ""].filter(Boolean).join(" · "),
      match: matchText(posting.scoreLines), since: last ? agoLabel(last.on) : "", deadline: deadline(status, posting.expiresAt),
      reminder: remindOn ? { day: dayLabel(remindOn), text: remindText, due: isDue(remindOn) } : null,
    }));
  if (cards.length > 0) return <Board cards={cards} />;
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold">Applications</h1>
      <Card className="p-8 text-sm text-muted-foreground"><p>No applications yet. Open a posting in <Link className="link" href="/jobs">Jobs</Link> and press “Apply”.</p></Card>
    </div>
  );
}
