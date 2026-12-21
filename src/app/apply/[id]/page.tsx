import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { reviseKey } from "@/ai/revise";
import { scoreKeys } from "@/ai/score";
import { writeKey } from "@/ai/write";
import { LinkTabs } from "@/components/link-tabs";
import { ConfirmButton, Refresher } from "@/components/live";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { db } from "@/db/client";
import { THEMES } from "@/documents/html";
import { contentOf } from "@/documents/load";
import { emptyJobs, jobNumbers, letterPlain, letterTexts, resumeTexts } from "@/domain/document";
import { checkFacts, type Doubt } from "@/domain/fact-check";
import { canScore } from "@/domain/fit";
import { loadProfile } from "@/domain/load-profile";
import type { Prisma } from "@/generated/prisma/client";
import { timeText } from "@/postings/format";
import { SOURCE_LABELS } from "@/sources/labels";

import { restoreVersion, writeDocument } from "../../documents/actions";
import { StatusButton } from "../../applications/status-menu";
import { Fit } from "../../jobs/fit";
import { apply } from "../actions";
import { Chat } from "./chat";
import { CopyText } from "./copy";
import { DocumentEditor } from "./editor";
import { Preview } from "./preview";
import { ThemeToggle } from "./theme";

export const metadata: Metadata = { title: "Apply" };

const tabSchema = z.enum(["resume", "edit", "letter", "fit"]).catch("resume");
const ORIGINS = { WRITTEN: "Written by Claude", EDITED: "Edited by you", RESTORED: "Restored", CHAT: "Changed in the chat" } as const;
/** On wide screens each side scrolls on its own. */
const SIDE = "relative min-w-0 space-y-4 lg:h-full lg:overflow-y-auto";
const ROW = "grid grid-cols-[minmax(0,1fr)] gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_23rem] lg:grid-rows-[minmax(0,1fr)]";

const include = { versions: { orderBy: { createdAt: "desc" } }, messages: { orderBy: { createdAt: "asc" } } } satisfies Prisma.DocumentInclude;
type Job = { key: string | null; status: string; error: string | null; notBefore: Date | null };
const active = (job: Job | undefined) => job?.status === "QUEUED" || job?.status === "RUNNING";

export default async function ApplyPage({ params, searchParams }: PageProps<"/apply/[id]">) {
  const { id } = await params;
  const tab = tabSchema.parse((await searchParams).tab);
  const [posting, profile, profileRow] = await Promise.all([
    db.posting.findUnique({ where: { id }, include: { sources: { orderBy: { firstSeen: "asc" } }, application: { select: { id: true, status: true } }, documents: { include } } }),
    loadProfile(), db.profile.findUnique({ where: { id: 1 }, select: { updatedAt: true } }),
  ]);
  if (!posting) notFound();
  const jobs: Job[] = await db.job.findMany({
    where: { key: { in: [writeKey(id, "RESUME"), writeKey(id, "LETTER"), ...scoreKeys(id), ...posting.documents.map((document) => reviseKey(document.id))] } },
    orderBy: { createdAt: "desc" }, select: { key: true, status: true, error: true, notBefore: true },
  });
  const newest = (...keys: string[]) => jobs.find((job) => job.key !== null && keys.includes(job.key));
  const ready = canScore(profile);
  const scoreJob = newest(...scoreKeys(id));

  const load = (kind: "RESUME" | "LETTER") => {
    const document = posting.documents.find((entry) => entry.kind === kind);
    const current = document?.versions[0];
    const writing = newest(writeKey(id, kind));
    const revising = document && newest(reviseKey(document.id));
    const name = kind === "RESUME" ? "resume" as const : "letter" as const;
    const busy = active(writing) || active(revising);
    const status = active(writing) ? (writing!.notBefore ? `${writing!.error} Writing goes on by itself after that.` : `Claude is writing the ${name}. This can take a minute.`)
      : active(revising) ? (revising!.notBefore ? `${revising!.error} Claude answers by itself after that.` : "Claude is working on it…") : null;
    const failed = writing?.status === "FAILED" ? writing.error : null;
    if (!document || !current) return { kind, name, busy, status, failed, written: null };
    const loaded = contentOf(kind, current.content);
    const texts = loaded.kind === "RESUME" ? resumeTexts(loaded.content, profile) : letterTexts(loaded.content);
    const doubts = checkFacts(texts, profile, `${posting.title}\n${posting.description}`, kind === "LETTER" ? `${posting.company}\n${posting.title}` : "");
    // A failed answer matters only while its request still waits for one.
    const chatError = revising?.status === "FAILED" && document.messages.at(-1)?.role === "USER" ? revising.error : null;
    return { kind, name, busy, status, failed, written: { document, current, loaded, doubts, chatError } };
  };
  const resume = load("RESUME");
  const letter = load("LETTER");
  type Loaded = typeof resume;
  const shown = tab === "fit" ? null : tab === "letter" ? letter : resume;

  const preview = ({ written }: Loaded) => written && <Preview src={`/documents/${written.document.id}/preview?version=${written.current.id}&theme=${written.document.theme}`} />;
  const editor = ({ written, busy }: Loaded) => written && <DocumentEditor key={written.current.id} id={written.document.id} initial={written.loaded} busy={busy} jobs={written.loaded.kind === "RESUME" ? jobNumbers(profile, written.loaded.content.experience).map((at) => profile.experience[at] ?? null).map((job) => job && { role: job.role, start: job.start, end: job.end }) : []} languages={profile.languages} />;
  const state = ({ kind, name, status, failed, written }: Loaded) => (
    <>
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      {failed && <p role="alert" className="text-sm break-words text-destructive">{failed}</p>}
      {!written && !status && (ready ? (
        <form action={writeDocument.bind(null, id, kind)}><Button variant="outline">Write the {name}</Button></form>
      ) : (
        <p className="text-sm text-muted-foreground">It’s written from your profile, which is still empty. <Link className="link" href="/profile">Fill in your profile</Link> first.</p>
      ))}
    </>
  );
  const chat = ({ name, busy, status, written }: Loaded) => (
    <Chat
      documentId={written?.document.id ?? null} name={name} busy={busy} status={status} error={written?.chatError ?? null}
      messages={(written?.document.messages ?? []).map((message) => ({ id: message.id, mine: message.role === "USER", text: message.text, changed: message.versionId !== null }))}
    />
  );

  const empty = shown?.written?.loaded.kind === "RESUME" ? emptyJobs(shown.written.loaded.content) : [];

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100dvh-3rem)]">
      <Refresher active={resume.busy || letter.busy || active(scoreJob)} />
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-balance">{posting.title}</h1>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {posting.company && <li>{posting.company}</li>}
            <li><Link className="link" href={`/jobs?status=${posting.status}&id=${id}`}>Posting</Link></li>
            {posting.sources.filter((source) => source.url).slice(0, 1).map((source) => <li key={source.id}><a className="link" href={source.url} target="_blank" rel="noreferrer">Open on {source.source === "MANUAL" ? "its site" : SOURCE_LABELS[source.source]}</a></li>)}
          </ul>
        </div>
        {posting.application ? <StatusButton id={posting.application.id} status={posting.application.status} /> : <form action={apply.bind(null, id)}><Button>Apply</Button></form>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LinkTabs label="Parts of the application" tabs={([["resume", "Resume"], ["edit", "Edit"], ["letter", "Cover letter"], ["fit", posting.score === null ? "Fit" : `Fit ${posting.score}`]] as const).map(([value, label]) => ({ href: `/apply/${id}${value === "resume" ? "" : `?tab=${value}`}`, label, active: tab === value }))} />
        {shown?.written && (
          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle key={shown.kind} id={shown.written.document.id} theme={shown.written.document.theme} themes={Object.entries(THEMES)} />
            <form key={`again${shown.kind}`} action={writeDocument.bind(null, id, shown.kind)}><ConfirmButton title={`Write the ${shown.name} again from your profile?`} detail="This version stays in the list. Edits you haven’t saved are lost." disabled={shown.busy}>Write again</ConfirmButton></form>
            {shown.written.loaded.kind === "LETTER" && <CopyText text={letterPlain(shown.written.loaded.content)} />}
            {empty.length > 0 ? <Button disabled aria-describedby="empty-jobs">Download PDF</Button> : <Button asChild><a href={`/documents/${shown.written.document.id}/pdf`}>Download PDF</a></Button>}
          </div>
        )}
      </div>

      {empty.length > 0 && <p id="empty-jobs" role="alert" className="text-sm text-destructive">{empty.join(" and ")} {empty.length === 1 ? "has" : "have"} no points. Add at least one {tab === "edit" ? "below" : <>under <Link className="link" href={`/apply/${id}?tab=edit`}>Edit</Link></>} to download the resume.</p>}

      {/* Hidden tabs stay on the page, so text typed there isn't lost; only the open one shows its preview. The chat is beside every tab: the letter's on its own tab, the resume's on the others. */}
      <div className={ROW}>
        <div hidden={tab !== "resume"} className={SIDE}>
          {state(resume)}
          {resume.written && <Doubts doubts={resume.written.doubts} />}
          {tab === "resume" && preview(resume)}
          {resume.written && <Versions document={resume.written.document} busy={resume.busy} />}
        </div>
        <div hidden={tab !== "edit"} className={`${SIDE} lg:px-1`}>
          {state(resume)}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 2xl:grid-cols-2 2xl:items-start">
            <div>{editor(resume)}</div>
            <div className="2xl:sticky 2xl:top-0">{tab === "edit" && preview(resume)}</div>
          </div>
        </div>
        <div hidden={tab !== "letter"} className={SIDE}>
          {state(letter)}
          {letter.written && <Doubts doubts={letter.written.doubts} />}
          {letter.written && <details className="rounded-lg border bg-card px-4 py-3"><summary className="w-fit text-sm font-medium">Edit the letter by hand</summary><div className="mt-4">{editor(letter)}</div></details>}
          {tab === "letter" && preview(letter)}
          {letter.written && <Versions document={letter.written.document} busy={letter.busy} />}
        </div>
        <div hidden={tab !== "fit"} className="min-w-0 lg:h-full lg:min-h-0">
          {tab === "fit" && (
            <Card className="relative block p-6 lg:max-h-full lg:overflow-y-auto">
              <Fit alone posting={posting} ready={ready} outdated={Boolean(posting.scoredAt && profileRow && posting.scoredAt < profileRow.updatedAt)} job={scoreJob ?? null} />
            </Card>
          )}
        </div>
        <div hidden={tab === "letter"} className="min-w-0 lg:h-full lg:min-h-0">{chat(resume)}</div>
        <div hidden={tab !== "letter"} className="min-w-0 lg:h-full lg:min-h-0">{chat(letter)}</div>
      </div>
    </div>
  );
}

function Doubts({ doubts }: { doubts: Doubt[] }) {
  return (
    <Card className="gap-0 px-4 py-3 text-sm">
      <h2 className="font-medium">{doubts.length === 0 ? "No unknown numbers or names" : `Check ${doubts.length === 1 ? "this" : "these"}: not found in your profile`}</h2>
      {doubts.length > 0 && (
        <ul className="mt-2 space-y-2">
          {doubts.map((doubt, index) => (
            <li key={index}>
              <span className="font-medium text-warning">{doubt.found.join(", ")}</span>
              <span className="text-muted-foreground"> in {doubt.where}{doubt.inPosting && ", also in the posting"}</span>
              <p className="text-muted-foreground">{doubt.text}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-muted-foreground">This compares numbers, names and technologies only. Read the text yourself before you send it.</p>
    </Card>
  );
}

function Versions({ document, busy }: { document: Prisma.DocumentGetPayload<{ include: typeof include }>; busy: boolean }) {
  const [current, ...older] = document.versions;
  return (
    <section className="text-sm">
      <h2 className="font-medium">Versions</h2>
      <Card className="mt-2 gap-0 py-0"><ul className="divide-y">
        <li className="px-4 py-2">{ORIGINS[current.origin]}, {timeText(current.createdAt)} <span className="text-muted-foreground">(this one)</span></li>
        {older.map((version) => (
          <li key={version.id} className="flex items-center justify-between gap-3 px-4 py-2">
            <span>{ORIGINS[version.origin]}, {timeText(version.createdAt)}</span>
            <span className="flex gap-4">
              <a className="link" href={`/documents/${document.id}/preview?version=${version.id}`} target="_blank">View</a>
              <form action={restoreVersion.bind(null, document.id, version.id)}><Button variant="link" className="h-auto p-0" disabled={busy}>Restore</Button></form>
            </span>
          </li>
        ))}
      </ul></Card>
    </section>
  );
}
