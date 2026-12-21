import type { Experience, Source } from "@/generated/prisma/enums";

/** What every source hands back, before it reaches the database. */
export type RawPosting = {
  externalId: string;
  url: string;
  title: string;
  company: string;
  /** The place as the site words it. */
  place: string;
  cities: string[];
  remote: boolean | null;
  salary: Salary | null;
  description: string;
  complete: boolean;
  postedAt: Date | null;
  expiresAt: Date | null;
};

export type Salary = { min: number | null; max: number | null; currency: string; period: "hour" | "day" | "month" | "year"; approx?: boolean };

/** One request's worth of a saved search. */
export type SourceQuery = {
  /** A job title or a technology, as `by` says. */
  keyword: string;
  /** A title is searched as text; a technology may name one of the site's sections. */
  by?: "title" | "technology";
  /** Whether a posting's title is one the search wants; what doesn't fit is dropped before any more is read. */
  fits?: (title: string) => boolean;
  experience: Experience[];
  remoteOnly: boolean;
  country: string;
  /** Every title of the search, for services that take them in one request; `keyword` then only names them. */
  titles?: string[];
  /** These narrow a request where each posting costs money; all are checked again here. */
  excludeWords?: string[];
  excludeCompanies?: string[];
  languages?: string[];
  excludeLanguages?: string[];
  /** Only postings from the last so many hours. */
  maxAgeHours?: number | null;
};

export type SourceContext = {
  signal?: AbortSignal;
  /** When this search last succeeded here; null the first time. */
  since: Date | null;
  /** Which of these ids are in the database already. */
  known: (externalIds: string[]) => Promise<Set<string>>;
  /** Addresses of this search's open postings here that still lack their full text, newest first. */
  incomplete?: () => Promise<string[]>;
  /** This source's newest ids in the database, so they aren't paid for again. */
  have?: () => Promise<string[]>;
  /** Called with what a request used of a quota; one unless said otherwise. */
  onRequest?: (units?: number) => void;
};

export type SourceResult = { postings: RawPosting[]; warnings: string[] };

export type JobSource = {
  id: Source;
  search: (query: SourceQuery, context: SourceContext) => Promise<SourceResult>;
};

/** A failure worded for the screen. */
export class SourceError extends Error {
  constructor(message: string, readonly blocked = false) {
    super(message);
    this.name = "SourceError";
  }
}
