import { DEFAULT_DAYS } from "@/postings/defaults";
import type { Filters } from "@/postings/query";

/** The Jobs page with some of its filters changed; what's as by default stays out of the address. */
export function hrefWith(filters: Filters, change: Partial<Filters>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...filters, ...change })) {
    if (value === undefined || value === "" || (name === "show" && value === 50) || (name === "days" && value === DEFAULT_DAYS)) continue;
    for (const one of Array.isArray(value) ? value : [value]) params.append(name, String(one));
  }
  return `/jobs?${params}`;
}

const NONE = { q: "", search: undefined, source: [], days: DEFAULT_DAYS, remote: undefined, fresh: undefined } as const;

/** Every filter back as it starts; the tab and the order stay. */
export const cleared = (filters: Filters): Filters => ({ ...filters, ...NONE, source: [], id: undefined, show: 50 });
export const isFiltered = (filters: Filters) => Boolean(filters.q || filters.search || filters.source.length > 0 || filters.days !== DEFAULT_DAYS || filters.remote || filters.fresh);
