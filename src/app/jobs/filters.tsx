"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";

import { ANY } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Filters } from "@/postings/query";

import { cleared, hrefWith, isFiltered } from "./href";

type Options = (readonly [string, string])[];

/** How long typing must pause before the list is searched. */
const PAUSE_MS = 300;

/** The filters above the list. Each change applies at once; typing, after a short pause. */
export function JobFilters({ filters, total, searches, sites, periods }: { filters: Filters; total: number; searches: Options; sites: Options; periods: Options }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // A choice shows at once, while its list is on the way.
  const [shown, show] = useOptimistic(filters);
  const [text, setText] = useState(filters.q);
  const [sent, setSent] = useState(filters.q);
  const field = useRef<HTMLInputElement>(null);

  // The address changed some other way, such as by the Back button.
  if (!pending && filters.q !== sent) {
    setSent(filters.q);
    setText(filters.q);
  }

  const go = (next: Filters, replace = false) => {
    setSent(next.q);
    start(() => {
      show(next);
      router[replace ? "replace" : "push"](hrefWith(next, {}), { scroll: false });
    });
  };
  // Another choice takes along what's typed but not sent yet.
  const change = (part: Partial<Filters>) => go({ ...shown, q: text.trim(), ...part, id: undefined, show: 50 });

  const typed = text.trim();
  const waiting = typed !== sent;
  const latest = useRef(() => {});
  useEffect(() => {
    latest.current = () => go({ ...shown, q: typed, id: undefined, show: 50 }, true);
  });
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => latest.current(), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed, waiting]);

  const clear = () => {
    setText("");
    go(cleared(shown));
    // The button goes away, so the keyboard is put somewhere useful.
    field.current?.focus();
  };

  const choice = (name: "search" | "source" | "days", label: string, options: Options, width: string) => {
    const value = shown[name] ?? ANY;
    return (
      <Select value={value} onValueChange={(chosen) => change({ [name]: chosen === ANY ? undefined : chosen })}>
        <SelectTrigger aria-label={label} className={width}><SelectValue>{options.find(([option]) => option === value)?.[1]}</SelectValue></SelectTrigger>
        <SelectContent>{options.map(([option, title]) => <SelectItem key={option} value={option}>{title}</SelectItem>)}</SelectContent>
      </Select>
    );
  };
  const tick = (name: "remote" | "fresh" | "sort", label: string, on: "1" | "fit") => (
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={Boolean(shown[name])} onCheckedChange={(checked) => change({ [name]: checked === true ? on : undefined })} /> {label}</label>
  );

  return (
    <div role="search" className="flex flex-wrap items-center gap-2">
      <Input ref={field} className="w-56" type="search" value={text} onChange={(event) => setText(event.target.value)} maxLength={100} placeholder="Title, company or text" aria-label="Search postings" />
      {choice("search", "Saved search", [[ANY, "All searches"], ...searches], "w-40")}
      {choice("source", "Site", [[ANY, "All sites"], ...sites], "w-36")}
      {choice("days", "Posted", [[ANY, "Posted any time"], ...periods], "w-44")}
      {tick("remote", "Remote", "1")}
      {tick("fresh", "New only", "1")}
      {tick("sort", "Best fit first", "fit")}
      {(isFiltered(shown) || typed !== "") && <Button type="button" variant="ghost" onClick={clear}>Clear filters</Button>}
      <span role="status" aria-busy={pending} className={`ml-auto text-sm text-muted-foreground tabular-nums ${pending ? "opacity-60" : ""}`}>{total} {total === 1 ? "posting" : "postings"}</span>
    </div>
  );
}
