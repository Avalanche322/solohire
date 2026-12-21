import { Button } from "@/components/ui/button";
import type { Note } from "@/postings/left-out";

import { keepAnyway } from "./actions";

/** What the searches' left-out words found in a posting, with the sentence, and the way to overrule them. */
export function LeftOut({ id, notes, hidden, kept }: { id: string; notes: Note[]; hidden: boolean; kept: boolean }) {
  if (notes.length === 0) return null;
  return (
    <section className="mt-4 rounded-lg border p-4 text-sm" aria-labelledby="left-out">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="left-out" className="font-medium">{hidden ? "Left out by your words" : kept ? "Kept by you, despite your left-out words" : "Mentions your left-out words"}</h2>
        {(hidden || kept) && <form action={keepAnyway.bind(null, id, hidden)}><Button variant="outline" size="sm">{hidden ? "Keep anyway" : "Leave out again"}</Button></form>}
      </div>
      <ul className="mt-2 space-y-2">
        {notes.map((note) => (
          <li key={note.name}><span className="font-medium">{note.name}</span><span className="text-muted-foreground"> · {note.why}</span>{note.line && <q className="mt-0.5 block text-muted-foreground">{note.line}</q>}</li>
        ))}
      </ul>
    </section>
  );
}
