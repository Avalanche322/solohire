import { DEFAULT_DAYS } from "@/postings/defaults";
import type { Filters } from "@/postings/query";

/** The cookie with the filters last chosen. */
export const LAST_FILTERS = "jobs_filters";
const KEPT = ["q", "search", "source", "days", "remote", "fresh", "sort"] as const;

/** An address that names any filter is shown as it is; one that names none gets those last chosen. */
export const namesFilters = (params: Record<string, unknown>) => KEPT.some((name) => params[name] !== undefined);
/** The filters to keep for the next visit: not the tab, the open posting or how far the list was shown. */
export const lastFilters = (filters: Filters) => String(paramsOf(Object.fromEntries(KEPT.map((name) => [name, filters[name]]))));

function paramsOf(values: Partial<Filters>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined || value === "" || (name === "show" && value === 50)) continue;
    for (const one of Array.isArray(value) ? value : [value]) params.append(name, String(one));
  }
  return params;
}

/** The Jobs page with some of its filters changed. The period is always in the address, so it never counts as one without filters. */
export function hrefWith(filters: Filters, change: Partial<Filters>): string {
  return `/jobs?${paramsOf({ ...filters, ...change })}`;
}

const NONE = { q: "", search: undefined, source: [], days: DEFAULT_DAYS, remote: undefined, fresh: undefined } as const;

/** Every filter back as it starts; the tab and the order stay. */
export const cleared = (filters: Filters): Filters => ({ ...filters, ...NONE, source: [], id: undefined, show: 50 });
export const isFiltered = (filters: Filters) => Boolean(filters.q || filters.search || filters.source.length > 0 || filters.days !== DEFAULT_DAYS || filters.remote || filters.fresh);
