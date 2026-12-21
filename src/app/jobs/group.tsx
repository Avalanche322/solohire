import Link from "next/link";

import type { PostingStatus, Source } from "@/generated/prisma/enums";
import { salaryText } from "@/postings/format";
import type { Filters } from "@/postings/query";
import { SOURCE_LABELS } from "@/sources/labels";

import { hrefWith } from "./href";

type Other = {
  id: string; title: string; place: string; remote: boolean | null; status: PostingStatus; expiresAt: Date | null;
  salaryMin: number | null; salaryMax: number | null; salaryCurrency: string | null; salaryPeriod: string | null; salaryApprox: boolean; sources: { source: Source }[];
};

const SHOWN = 5;
const STATUS: Record<PostingStatus, string> = { INBOX: "", SAVED: "saved", DISMISSED: "dismissed" };

/** The company's other postings with this description, whatever the filters, so nothing about the job is hidden. */
export function Group({ postings, filters }: { postings: Other[]; filters: Filters }) {
  if (postings.length === 0) return null;
  const now = new Date();
  const row = (posting: Other) => (
    <li key={posting.id}>
      <Link className="link" scroll={false} href={hrefWith(filters, { id: posting.id })}>{posting.title}</Link>
      <span className="text-muted-foreground">{[posting.place, posting.remote && !/remote/i.test(posting.place) ? "Remote" : "", salaryText(posting), [...new Set(posting.sources.map(({ source }) => SOURCE_LABELS[source]))].join(", "), STATUS[posting.status], posting.expiresAt && posting.expiresAt < now ? "expired" : ""].filter(Boolean).map((part) => ` · ${part}`).join("")}</span>
    </li>
  );
  return (
    <section className="mt-4 rounded-lg border p-4 text-sm" aria-labelledby="same-description">
      <h2 id="same-description" className="font-medium">Same description, posted {postings.length} more {postings.length === 1 ? "time" : "times"}</h2>
      <p className="text-muted-foreground">Save and Dismiss move them all; Apply is for the one you open.</p>
      <ul className="mt-2 space-y-1">{postings.slice(0, SHOWN).map(row)}</ul>
      {postings.length > SHOWN && <details className="mt-1"><summary className="cursor-pointer py-1 text-muted-foreground hover:text-foreground">Show {postings.length - SHOWN} more</summary><ul className="mt-1 space-y-1">{postings.slice(SHOWN).map(row)}</ul></details>}
    </section>
  );
}
