import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { dayLabel, dayOf, isDue, STATUS_LABELS, today } from "@/applications/status";
import { ConfirmButton } from "@/components/live";
import { db } from "@/db/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { clearReminder, deleteApplication, undoMove } from "../actions";
import { MoveForm, ReminderForm } from "./forms";

export const metadata: Metadata = { title: "Application" };

const KINDS = { RESUME: "Resume", LETTER: "Cover letter" } as const;

export default async function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  const application = await db.application.findUnique({
    where: { id: (await params).id },
    include: { posting: { include: { sources: true } }, events: { orderBy: { createdAt: "desc" } } },
  });
  if (!application) notFound();
  const { posting, events } = application;
  const versions = await db.documentVersion.findMany({ where: { id: { in: events.flatMap((event) => event.versionIds) } }, select: { id: true, documentId: true, document: { select: { kind: true } } } });

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <Link className="link text-sm" href="/applications">Back to applications</Link>
        <h1 className="mt-2 text-xl font-semibold">{posting.title}</h1>
        <p className="mt-0.5 text-muted-foreground">{[posting.company, STATUS_LABELS[application.status]].filter(Boolean).join(" · ")}</p>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <li><Link className="link" href={`/jobs?status=${posting.status}&id=${posting.id}`}>Posting</Link></li>
          <li><Link className="link" href={`/apply/${posting.id}`}>Resume, letter and fit</Link></li>
          {posting.sources.filter((source) => source.url).slice(0, 1).map((source) => <li key={source.id}><a className="link" href={source.url} target="_blank" rel="noreferrer">Open on its site</a></li>)}
        </ul>
      </div>

      <section className="space-y-3">
        <h2 className="font-medium">Reminder</h2>
        {application.remindOn && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <p className={isDue(application.remindOn) ? "text-warning" : "text-muted-foreground"}>{dayLabel(application.remindOn)}: {application.remindText || "reminder"}</p>
            <form action={clearReminder.bind(null, application.id)}><Button variant="outline">Done</Button></form>
          </div>
        )}
        <ReminderForm key={`${application.remindOn?.getTime()}${application.remindText}`} id={application.id} day={application.remindOn ? dayOf(application.remindOn) : ""} text={application.remindText} />
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">History</h2>
        <MoveForm key={application.status} id={application.id} status={application.status} today={today()} />
        <Card className="gap-0 py-0"><ol className="divide-y text-sm">
          {events.map((event, index) => (
            <li key={event.id} className="flex items-start justify-between gap-4 px-4 py-2.5">
              <div>
                <p><span className="font-medium">{STATUS_LABELS[event.status]}</span> <span className="text-muted-foreground">{dayLabel(event.on)}</span></p>
                {event.note && <p className="break-words whitespace-pre-line text-muted-foreground">{event.note}</p>}
                {event.versionIds.length > 0 && (
                  <p className="flex gap-4">
                    {versions.filter((version) => event.versionIds.includes(version.id)).map((version) => (
                      <a key={version.id} className="link" target="_blank" href={`/documents/${version.documentId}/preview?version=${version.id}`}>{KINDS[version.document.kind]} at that time</a>
                    ))}
                  </p>
                )}
              </div>
              {index === 0 && events.length > 1 && <form action={undoMove.bind(null, application.id)}><Button variant="link" className="h-auto p-0">Undo</Button></form>}
            </li>
          ))}
        </ol></Card>
      </section>

      <form action={deleteApplication.bind(null, application.id)} className="border-t border-border pt-5">
        <ConfirmButton destructive title="Delete this application?" detail="Its reminder and history go too. The posting and its documents stay.">Delete application</ConfirmButton>
      </form>
    </div>
  );
}
