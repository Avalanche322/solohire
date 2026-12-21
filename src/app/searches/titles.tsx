"use client";

import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { suggest } from "./actions";

const split = (value: string) => value.split(/[,\n]/).map((title) => title.trim()).filter(Boolean);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The job titles, with other names for the same jobs to pick from. */
export function Titles({ initial }: { initial: string[] }) {
  const [value, setValue] = useState(initial.join(", "));
  const [offer, setOffer] = useState<{ titles: string[]; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const titles = split(value);
  const has = (title: string) => titles.some((entry) => same(entry, title));

  const ask = () => {
    const form = box.current?.closest("form");
    const field = (name: string) => String(form ? new FormData(form).get(name) ?? "" : "");
    start(async () => setOffer(await suggest({ titles: value, technologies: field("keywords"), excludeWords: field("excludeWords") })));
  };

  return (
    <div ref={box} className="space-y-3">
      <label className="block space-y-1 text-sm">
        <span className="block font-medium">Job titles</span>
        <Input name="titles" required value={value} onChange={(event) => setValue(event.target.value)} />
        <span className="block text-muted-foreground">Separate with commas, as many as you need, e.g. full-stack, full stack, fullstack. Sites are asked for them exactly as written, so add every spelling and wording you want. On the free sites set to job titles, each one is a request of its own. Only postings whose title has every word of one of these are kept, at any level.</span>
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <Button type="button" variant="outline" size="sm" disabled={pending || titles.length === 0} onClick={ask}>{pending ? "Asking Claude…" : "Suggest titles"}</Button>
        <span>Other names for these jobs. Uses your Claude plan.</span>
      </div>
      <div role="status" className="space-y-2 text-sm empty:hidden">
        {!pending && offer && !offer.error && offer.titles.length === 0 && <p>Claude had no other titles to add.</p>}
        {!pending && offer && offer.titles.length > 0 && <p>Pick the ones to add, then save the search.</p>}
      </div>
      {!pending && offer?.error && <p role="alert" className="text-sm text-destructive">{offer.error}</p>}
      {!pending && offer && offer.titles.length > 0 && (
        <ul aria-label="Suggested titles" className="flex flex-wrap gap-2">
          {offer.titles.map((title) => (
            <li key={title}><Button type="button" variant="outline" size="sm" aria-pressed={has(title)} className="rounded-full font-normal aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:aria-pressed:border-primary dark:aria-pressed:bg-accent" onClick={() => setValue((has(title) ? titles.filter((entry) => !same(entry, title)) : [...titles, title]).join(", "))}>{title}</Button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
