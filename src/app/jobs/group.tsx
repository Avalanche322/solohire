import Link from "next/link";

import type { ApplicationStatus, Source } from "@/generated/prisma/enums";
import { STATUS_LABELS } from "@/applications/status";
import { salaryText } from "@/postings/format";
import type { Filters } from "@/postings/query";
import { SOURCE_LABELS } from "@/sources/labels";

import { hrefWith } from "./href";

type Other = {
  id: string; title: string; place: string; remote: boolean | null; expiresAt: Date | null;
  salaryMin: number | null; salaryMax: number | null; salaryCurrency: string | null; salaryPeriod: string | null; salaryApprox: boolean; sources: { source: Source }[]; application: { status: ApplicationStatus } | null;
};

const SHOWN = 5;

/** The company's other postings of this job, whatever the filters, so nothing about it is hidden. */
export function Group({ postings, filters }: { postings: Other[]; filters: Filters }) {
  if (postings.length === 0) return null;
  const now = new Date();
  const row = (posting: Other) => (
    <li key={posting.id}>
      <Link className="link" scroll={false} href={hrefWith(filters, { id: posting.id })}>{posting.title}</Link>
      <span className="text-muted-foreground">{[posting.place, posting.remote && !/remote/i.test(posting.place) ? "Remote" : "", salaryText(posting), [...new Set(posting.sources.map(({ source }) => SOURCE_LABELS[source]))].join(", "), posting.application ? `Application: ${STATUS_LABELS[posting.application.status]}` : "", posting.expiresAt && posting.expiresAt < now ? "expired" : ""].filter(Boolean).map((part) => ` · ${part}`).join("")}</span>
    </li>
  );
  return (
    <section className="mt-4 rounded-lg border p-4 text-sm" aria-labelledby="same-description">
      <h2 id="same-description" className="font-medium">The same job, posted {postings.length} more {postings.length === 1 ? "time" : "times"}</h2>
      <p className="text-muted-foreground">They count as one: Save, Dismiss and Apply move them all. Apply writes for the one you open.</p>
      <ul className="mt-2 space-y-1">{postings.slice(0, SHOWN).map(row)}</ul>
      {postings.length > SHOWN && <details className="mt-1"><summary className="cursor-pointer py-1 text-muted-foreground hover:text-foreground">Show {postings.length - SHOWN} more</summary><ul className="mt-1 space-y-1">{postings.slice(SHOWN).map(row)}</ul></details>}
    </section>
  );
}
