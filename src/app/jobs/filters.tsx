"use client";

import { ChevronDownIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";

import { ANY } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Filters } from "@/postings/query";

import { cleared, hrefWith, isFiltered, LAST_FILTERS, lastFilters } from "./href";

type Options = (readonly [string, string])[];

/** How long typing must pause before the list is searched. */
const PAUSE_MS = 300;

/** Keeps the filters for the next visit to Jobs. */
function remember(filters: Filters) {
  document.cookie = `${LAST_FILTERS}=${encodeURIComponent(lastFilters(filters))}; path=/; max-age=31536000; samesite=lax`;
}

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
    remember(next);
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

  const choice = (name: "search" | "days", label: string, options: Options, width: string) => {
    const value = name === "days" ? shown.days : shown[name] ?? ANY;
    return (
      <Select value={value} onValueChange={(chosen) => change({ [name]: chosen === ANY ? undefined : chosen } as Partial<Filters>)}>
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
      <Sites options={sites} chosen={shown.source} change={(source) => change({ source })} />
      {choice("days", "Posted", [["all", "Posted any time"], ...periods], "w-44")}
      {tick("remote", "Remote", "1")}
      {tick("fresh", "New only", "1")}
      {tick("sort", "Best fit first", "fit")}
      {(isFiltered(shown) || typed !== "") && <Button type="button" variant="ghost" onClick={clear}>Clear filters</Button>}
      <span role="status" aria-busy={pending} className={`ml-auto text-sm text-muted-foreground tabular-nums ${pending ? "opacity-60" : ""}`}>{total} {total === 1 ? "posting" : "postings"}</span>
    </div>
  );
}

/** Any number of sites; none chosen is all of them. The menu stays open while ticking. */
function Sites({ options, chosen, change }: { options: Options; chosen: string[]; change: (source: Filters["source"]) => void }) {
  const names = options.filter(([value]) => chosen.includes(value)).map(([, title]) => title);
  const shown = names.length === 0 ? "All sites" : names.length <= 2 ? names.join(", ") : `${names.length} sites`;
  const toggle = (value: string) => change(options.map(([option]) => option).filter((option) => (option === value ? !chosen.includes(option) : chosen.includes(option))) as Filters["source"]);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger aria-label={`Sites: ${shown}${names.length > 2 ? ` (${names.join(", ")})` : ""}`} className="flex h-9 w-40 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50">
        <span className="truncate">{shown}</span>
        <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {options.map(([value, title]) => (
          <DropdownMenuCheckboxItem key={value} checked={chosen.includes(value)} onCheckedChange={() => toggle(value)} onSelect={(event) => event.preventDefault()}>{title}</DropdownMenuCheckboxItem>
        ))}
        {chosen.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => change([])}>All sites</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
