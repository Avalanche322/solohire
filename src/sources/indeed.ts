import { z } from "zod";

import { getText } from "./fetch";
import { plainWords } from "./paid";
import { dateOf, tidy, whole } from "./text";
import { SourceError, type JobSource, type RawPosting, type Salary } from "./types";

// Indeed's postings through TheirStack, which charges one credit for every posting it
// returns, also one it returned before; those we have are left out of the request.

const URL_ = "https://api.theirstack.com/v1/jobs/search";
const HOUR = 3_600_000;
/** What the free plan allows: 25 postings a page, 5 pages. */
const PAGE = 25;
const MAX_PAGES = 5;
const FIRST_RUN_HOURS = 7 * 24;

const text = z.string().nullish().transform((value) => value ?? "");
const jobSchema = z.object({
  id: z.union([z.string(), z.number()]), job_title: z.string().min(1), company: text, company_object: z.object({ name: text }).nullish(), url: text, source_url: text,
  location: text, remote: z.boolean().nullish(), hybrid: z.boolean().nullish(), description: text, date_posted: text, closed_at: text,
  min_salary: z.unknown().optional(), max_salary: z.unknown().optional(), salary_currency: text, salary_period: text,
});
const answerSchema = z.object({ data: z.array(z.unknown()) });

const PERIODS: Record<string, Salary["period"]> = { hour: "hour", hourly: "hour", day: "day", daily: "day", month: "month", monthly: "month", year: "year", yearly: "year", annual: "year" };
/** Places that name no city, as Indeed's Polish and English pages write them. */
const NO_CITY = /^(?:zdalnie|praca zdalna|remote|polska|poland)$/i;

const unreadable = () => new SourceError("The Indeed service's answer has changed and can't be read.");

/** The postings of one page, and how many entries it had. */
export function indeedPage(json: unknown): { postings: RawPosting[]; count: number } {
  const answer = answerSchema.safeParse(json);
  if (!answer.success) throw unreadable();
  const postings = answer.data.data.flatMap((entry): RawPosting[] => {
    const parsed = jobSchema.safeParse(entry);
    if (!parsed.success) return [];
    const job = parsed.data;
    // The employer's own page when there is one: that's where one applies.
    const url = [job.url, job.source_url].find((address) => /^https?:\/\//.test(address));
    if (!url) return [];
    // "00-843 Warszawa" and "Warszawa, mazowieckie" are both Warszawa.
    const city = job.location.replace(/^\d{2}-\d{3}\s+/, "").split(",")[0].trim();
    const away = NO_CITY.test(city);
    const min = whole(job.min_salary);
    const max = whole(job.max_salary);
    const period = PERIODS[job.salary_period.toLowerCase()];
    return [{
      externalId: String(job.id), url, title: job.job_title, company: job.company_object?.name || job.company,
      place: [away ? "" : job.location, job.hybrid ? "Hybrid" : ""].filter(Boolean).join(", "), cities: city && !away ? [city] : [],
      remote: job.remote || /zdaln|remote/i.test(city) ? true : job.remote === false ? false : null,
      salary: period && job.salary_currency && (min || max) ? { min, max, currency: job.salary_currency, period } : null,
      description: tidy(job.description), complete: job.description.length >= 200, postedAt: dateOf(job.date_posted || null), expiresAt: dateOf(job.closed_at || null),
    }];
  });
  if (answer.data.data.length > 0 && postings.length === 0) throw unreadable();
  return { postings, count: answer.data.data.length };
}

/** The day postings are wanted from (the service knows no hours), and when it must have found them. */
export function indeedPeriod(since: Date | null, maxAgeHours: number | null | undefined, now = Date.now()) {
  const from = new Date(now - (maxAgeHours ?? (since ? 30 * 24 : FIRST_RUN_HOURS)) * HOUR);
  return { posted_at_gte: from.toISOString().slice(0, 10), ...(since && { discovered_at_gte: since.toISOString() }) };
}

export const indeed: JobSource = {
  id: "INDEED",
  async search(query, context) {
    const key = process.env.THEIRSTACK_API_KEY;
    if (!key) throw new SourceError("Add THEIRSTACK_API_KEY to .env.local to search Indeed postings.", true);
    const have = ((await context.have?.()) ?? []).map(Number).filter(Number.isSafeInteger);
    const body = {
      job_title_or: query.titles ?? [query.keyword], job_title_not: plainWords(query.excludeWords), company_name_not: query.excludeCompanies ?? [],
      job_country_code_or: [query.country.toUpperCase()], url_domain_or: ["indeed.com"], job_id_not: have, ...indeedPeriod(context.since, query.maxAgeHours), limit: PAGE,
      ...(query.remoteOnly && { workplace_types_or: ["remote"] }),
    };
    const postings: RawPosting[] = [];
    const warnings: string[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      let read: ReturnType<typeof indeedPage>;
      try {
        read = indeedPage(JSON.parse(await getText(URL_, { hosts: ["api.theirstack.com"], headers: { authorization: `Bearer ${key}` }, post: { ...body, page }, signal: context.signal, robots: false })));
      } catch (error) {
        const failure = error instanceof SyntaxError ? unreadable() : error;
        // Earlier pages are paid for, so they are kept.
        if (page === 0 || !(failure instanceof SourceError)) throw failure;
        warnings.push(`Only part of Indeed's postings came in: ${failure.message}`);
        break;
      }
      context.onRequest?.(read.count);
      postings.push(...read.postings);
      if (read.count < PAGE) break;
      if (page === MAX_PAGES - 1) warnings.push(`Indeed had more than ${PAGE * MAX_PAGES} postings for this search; the rest were left out. Make the job titles narrower.`);
    }
    return { postings, warnings };
  },
};
