import type { Filters } from "@/postings/query";

/** The Jobs page with some of its filters changed. */
export function hrefWith(filters: Filters, change: Partial<Filters>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...filters, ...change })) if (value !== undefined && value !== "" && !(name === "show" && value === 50)) params.set(name, String(value));
  return `/jobs?${params}`;
}

const NONE = { q: "", search: undefined, source: undefined, days: undefined, remote: undefined, fresh: undefined } as const;

/** Every filter off; the tab and the order stay. */
export const cleared = (filters: Filters): Filters => ({ ...filters, ...NONE, id: undefined, show: 50 });
export const isFiltered = (filters: Filters) => (Object.keys(NONE) as (keyof typeof NONE)[]).some((name) => Boolean(filters[name]));
