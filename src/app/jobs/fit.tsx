import Link from "next/link";
import { z } from "zod";

import { beforeCap, breakdownSchema, PARTS, scoreLineSchema, type ScoreLine, type Summary } from "@/domain/fit";
import type { Posting } from "@/generated/prisma/client";
import { Button } from "@/components/ui/button";

import { scorePosting } from "./actions";

const VERDICTS = { yes: ["Yes", "text-primary"], partial: ["Partly", "text-warning"], no: ["No", "text-destructive"] } as const;

type Props = { posting: Posting; ready: boolean; outdated: boolean; /** On a page of its own, without the line above. */ alone?: boolean; job: { status: string; error: string | null; notBefore: Date | null } | null };

/** How the profile fits the open posting, line by line. */
export function Fit({ posting, ready, outdated, alone, job }: Props) {
  const lines = posting.score === null ? null : (z.array(scoreLineSchema).safeParse(posting.scoreLines).data ?? null);
  const breakdown = lines ? (breakdownSchema.safeParse(posting.scoreBreakdown).data ?? null) : null;
  const busy = job?.status === "QUEUED" || job?.status === "RUNNING";
  return (
    <section className={alone ? "" : "mt-5 border-t border-border pt-5"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium">{lines ? <>Fit: <span className="tabular-nums">{posting.score}</span> of 100</> : "Fit"}</h2>
        {ready && !busy && <form action={scorePosting.bind(null, posting.id)}><Button variant="outline">{lines ? "Score again" : "Score this posting"}</Button></form>}
      </div>
      {breakdown?.cap && <p className="mt-1 text-sm text-warning">Lowered from {beforeCap(breakdown)} to {breakdown.cap.at}: {breakdown.cap.reason}</p>}
      {!ready && <p className="mt-1 text-sm text-muted-foreground">Scores compare a posting with your profile. <Link className="link" href="/profile">Fill in your profile</Link> first.</p>}
      {busy && <p role="status" className="mt-1 text-sm text-muted-foreground">{job.notBefore ? `${job.error} Scoring goes on by itself after that.` : "Scoring…"}</p>}
      {job?.status === "FAILED" && <p role="alert" className="mt-1 text-sm text-destructive">{job.error}</p>}
      {lines && outdated && !busy && <p className="mt-1 text-sm text-warning">Your profile has changed since this score.</p>}
      {lines && !posting.complete && <p className="mt-1 text-sm text-warning">Only part of the posting was available, so requirements may be missing.</p>}
      {breakdown?.summary && <InShort summary={breakdown.summary} />}
      {breakdown && (
        <ul className="mt-3 divide-y divide-border rounded-md border text-sm" aria-label="What the score is made of">
          {breakdown.parts.map((part) => (
            <li key={part.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[6.5rem_3.5rem_minmax(0,1fr)]">
              <span className="font-medium">{PARTS[part.id].label}</span>
              <span className="tabular-nums text-muted-foreground">{Math.round(part.points)} / {part.max}</span>
              <span className="col-span-2 sm:col-span-1">{part.reason}</span>
            </li>
          ))}
          {breakdown.cap && (
            <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[6.5rem_3.5rem_minmax(0,1fr)]">
              <span className="font-medium">Together</span>
              <span className="tabular-nums whitespace-nowrap text-muted-foreground">{beforeCap(breakdown)} / 100</span>
              <span className="col-span-2 text-warning sm:col-span-1">Lowered to {breakdown.cap.at}, the most a posting can get in this case.</span>
            </li>
          )}
        </ul>
      )}
      {lines && (
        <>
          <Group title="Required" lines={lines.filter((line) => line.confirmed && line.kind === "must")} />
          <Group title="Nice to have" lines={lines.filter((line) => line.confirmed && line.kind === "nice")} />
          <Group title="Not counted, because the posting’s text doesn’t seem to say so" lines={lines.filter((line) => !line.confirmed)} />
          <p className="mt-4 text-xs text-muted-foreground">
            Scored by {posting.scoredBy}. A required point weighs three times as much as a nice-to-have, and a partial match counts half.
            {breakdown && <> Level and place count when your <Link className="link" href="/profile#wishes">job wishes</Link> say what you want. With a required point missing the score can’t be over 69, with two or more not over 49.</>}
          </p>
        </>
      )}
    </section>
  );
}

function InShort({ summary: { role, strengths, gaps } }: { summary: Summary }) {
  const lists = [["Why you fit", strengths], ["What’s missing", gaps]] as const;
  return (
    <div className="mt-3 space-y-3 text-sm">
      {role && <div><h3 className="font-medium">The role</h3><p className="mt-0.5">{role}</p></div>}
      {lists.map(([title, points]) => points.length > 0 && (
        <div key={title}>
          <h3 className="font-medium">{title}</h3>
          <ul className="mt-0.5 list-disc space-y-0.5 pl-5">{points.map((point) => <li key={point}>{point}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

function Group({ title, lines }: { title: string; lines: ScoreLine[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="text-sm text-muted-foreground">{title}</h3>
      <ul className="mt-1 divide-y divide-border">
        {lines.map((line, index) => {
          const [label, color] = VERDICTS[line.verdict];
          return (
            <li key={index} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 py-2 text-sm">
              <span className={`font-medium ${color}`}>{label}</span>
              <div>
                <p>{line.text}</p>
                <p className="text-muted-foreground">{line.reason}</p>
                {line.evidence.length > 0 && (
                  <details className="mt-0.5 text-muted-foreground">
                    <summary className="w-fit">From your profile</summary>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">{line.evidence.map((entry) => <li key={entry}>{entry}</li>)}</ul>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
