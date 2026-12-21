import { z } from "zod";

import { getText } from "./fetch";
import { LANGUAGES, type Language } from "./language";
import { plainWords, regionName, wantedLanguages } from "./paid";
import { dateOf, tidy, whole } from "./text";
import { SourceError, type JobSource, type RawPosting, type Salary } from "./types";

// LinkedIn's postings through Fantastic.jobs, an actor on Apify. It charges for every
// posting it returns, so one request carries all of a search's titles.

const ACTOR = "https://api.apify.com/v2/acts/fantastic-jobs~advanced-linkedin-job-search-api/run-sync-get-dataset-items";
const HOUR = 3_600_000;
/** The actor needs a maximum; this one only keeps a mistake from using up the month's credit at once. */
const MOST = 200;
/** Prices in US dollars, seen on 20 December 2026. */
const JOB_USD = 0.005;
const START_USD = 0.01;
/** The actor knows no more than a week back in its quick range. */
const REACH_MS = 7 * 24 * HOUR - HOUR;
/** Postings reach the actor about an hour after LinkedIn. */
const DELAY_MS = 2 * HOUR;

const text = z.string().nullish().transform((value) => value ?? "");
const jobSchema = z.object({
  id: z.union([z.string(), z.number()]), linkedin_id: z.union([z.string(), z.number()]).nullish(), title: z.string().min(1), organization: text, url: z.string().regex(/^https:\/\//),
  locations_normalized: z.array(z.string()).nullish(), location_type: text, ai_work_arrangement: text, date_posted: text, date_valid_through: text, description_text: text,
  ai_salary_currency: text, ai_salary_value: z.unknown().optional(), ai_salary_min_value: z.unknown().optional(), ai_salary_max_value: z.unknown().optional(), ai_salary_unit_text: text,
});

const PERIODS: Record<string, Salary["period"]> = { HOUR: "hour", DAY: "day", MONTH: "month", YEAR: "year" };

/** The actor's times are UTC without saying so. */
const utc = (value: string) => dateOf(/T[\d:.]+$/.test(value) ? `${value}Z` : value);

export function linkedinPostings(json: unknown): RawPosting[] {
  if (!Array.isArray(json)) throw new SourceError("The LinkedIn service's answer has changed and can't be read.");
  const postings = json.flatMap((entry): RawPosting[] => {
    const parsed = jobSchema.safeParse(entry);
    if (!parsed.success) return [];
    const job = parsed.data;
    const places = job.locations_normalized ?? [];
    // "Krakow, Lesser Poland Voivodeship, Poland" names a city; "Poland" doesn't.
    const cities = places.flatMap((place) => (place.split(",").length >= 3 ? [place.split(",")[0].trim()] : []));
    const remote = job.location_type === "TELECOMMUTE" || job.ai_work_arrangement.startsWith("Remote") ? true : job.ai_work_arrangement ? false : null;
    const min = whole(job.ai_salary_min_value) ?? whole(job.ai_salary_value);
    const max = whole(job.ai_salary_max_value) ?? whole(job.ai_salary_value);
    const period = PERIODS[job.ai_salary_unit_text.toUpperCase()];
    return [{
      externalId: String(job.linkedin_id ?? job.id), url: job.url, title: job.title, company: job.organization, place: [...places, job.ai_work_arrangement].filter(Boolean).join(", "), cities, remote,
      // The service works pay out with a model, so it's shown as approximate.
      salary: period && job.ai_salary_currency && (min || max) ? { min, max, currency: job.ai_salary_currency, period, approx: true } : null,
      description: tidy(job.description_text), complete: job.description_text.length >= 200, postedAt: utc(job.date_posted), expiresAt: utc(job.date_valid_through),
    }];
  });
  if (json.length > 0 && postings.length === 0) throw new SourceError("The LinkedIn service's answer has changed and can't be read.");
  return postings;
}

/** From when postings are wanted: the last `maxAgeHours`, and nothing the last run already covered. */
export function linkedinAfter(since: Date | null, maxAgeHours: number | null | undefined, now = Date.now()): Date {
  const age = maxAgeHours ? now - maxAgeHours * HOUR : -Infinity;
  return new Date(Math.max(Math.max(age, since?.getTime() ?? -Infinity) - DELAY_MS, now - REACH_MS));
}

export const linkedin: JobSource = {
  id: "LINKEDIN",
  async search(query, context) {
    const key = process.env.APIFY_TOKEN;
    if (!key) throw new SourceError("Add APIFY_TOKEN to .env.local to search LinkedIn postings.", true);
    const languages = wantedLanguages(query);
    const input = {
      titleSearch: query.titles ?? [query.keyword], titleExclusionSearch: plainWords(query.excludeWords), organizationExclusionSearch: query.excludeCompanies ?? [],
      locationSearch: [regionName(query.country)], timeRange: "7d", datePostedAfter: linkedinAfter(context.since, query.maxAgeHours).toISOString().slice(0, 19),
      limit: MOST, descriptionType: "text",
      ...(languages && { aiLanguageFilter: languages.map((code: Language) => LANGUAGES[code]) }),
      ...(query.remoteOnly && { aiWorkArrangementFilter: ["Remote OK", "Remote Solely"] }),
    };
    const cap = (MOST * JOB_USD + START_USD).toFixed(2);
    const body = await getText(`${ACTOR}?maxTotalChargeUsd=${cap}`, { hosts: ["api.apify.com"], headers: { authorization: `Bearer ${key}` }, post: input, timeoutMs: 290_000, signal: context.signal, robots: false });
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new SourceError("The LinkedIn service's answer has changed and can't be read.");
    }
    const count = Array.isArray(json) ? json.length : 0;
    // Starting the actor costs as much as two postings.
    context.onRequest?.(count + START_USD / JOB_USD);
    return { postings: linkedinPostings(json), warnings: count >= MOST ? [`LinkedIn had more than ${MOST} postings for this search; the rest were left out. Make the job titles narrower.`] : [] };
  },
};
