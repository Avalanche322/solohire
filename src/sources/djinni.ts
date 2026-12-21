import { readFeed, type FeedItem } from "./feed";
import { getText } from "./fetch";
import { fromJobPosting, jobPostingsIn } from "./jobposting";
import { readWithoutGaps } from "./split";
import { dateOf, htmlToText, normal } from "./text";
import { SourceError, type JobSource, type RawPosting } from "./types";

// Djinni's RSS feed, with the company and place filled in from the JobPosting
// data in its public search pages, since the feed has neither.

const HOSTS = ["djinni.co"];
const FULL = 100;
const HOUR = 3_600_000;
const PAGE_SIZE = 15;
const MAX_PAGES = 4;

const CATEGORIES = [
  "Android", "Angular", "Architect", "Business Analyst", "C++", "Data Analyst", "Data Engineer", "Data Science", "DevOps", "Elixir", "Embedded",
  "Engineering Manager", "Flutter", "Fullstack", "Golang", "iOS", "Java", "JavaScript", "Kotlin", "Laravel", "ML AI", ".NET", "Node.js", "PHP",
  "Product Manager", "Project Manager", "Python", "QA", "QA Automation", "React.js", "React Native", "Ruby", "Rust", "Salesforce", "Scala",
  "Security", "SQL", "Support", "Svelte", "Sysadmin", "UI UX", "Unity", "Vue.js",
];
const ALIASES: Record<string, string> = { go: "Golang", react: "React.js", reactjs: "React.js", vue: "Vue.js", node: "Node.js", nodejs: "Node.js", "full stack": "Fullstack", dotnet: ".NET" };

export function djinniCategory(keyword: string): string | null {
  const key = normal(keyword);
  return ALIASES[key] ?? CATEGORIES.find((category) => normal(category) === key) ?? null;
}

const LEVELS = { JUNIOR: ["no_exp", "1y"], MIDDLE: ["2y"], SENIOR: ["3y", "4y"], LEAD: ["5y", "6y", "7y", "8y", "9y", "10y"] } as const;

const idIn = (url: string) => /\/jobs\/(\d+)/.exec(url)?.[1];

export function djinniPosting(item: FeedItem): RawPosting | null {
  const id = idIn(item.link);
  if (!id) return null;
  return {
    externalId: id, url: item.link.split("?")[0], title: item.title.trim(), company: "", place: "", cities: [], remote: null, salary: null,
    description: htmlToText(item.description), complete: true, postedAt: dateOf(item.pubDate), expiresAt: null,
  };
}

export const djinni: JobSource = {
  id: "DJINNI",
  async search(query, context) {
    const category = query.by === "title" ? null : djinniCategory(query.keyword);
    const paramsFor = (levels: readonly string[]) => {
      const params = new URLSearchParams(category ? { primary_keyword: category } : { all_keywords: query.keyword });
      for (const level of levels) params.append("exp_level", level);
      if (query.remoteOnly) params.set("employment", "remote");
      return params;
    };
    const read = async (levels: readonly string[]) => {
      const items = readFeed(await getText(`https://djinni.co/jobs/rss/?${paramsFor(levels)}`, { hosts: HOSTS, signal: context.signal, keepMs: HOUR }));
      return { postings: items.flatMap((item) => djinniPosting(item) ?? []), full: items.length >= FULL };
    };
    const asked = query.experience.flatMap((band) => LEVELS[band]);
    const narrower = (asked.length > 0 ? query.experience : (Object.keys(LEVELS) as (keyof typeof LEVELS)[])).map((band) => () => read(LEVELS[band]));
    const result = await readWithoutGaps(() => read(asked), narrower.length > 1 ? narrower : [], context, query.keyword);
    // Postings whose titles don't fit aren't kept, so their company and place aren't looked up.
    if (query.fits) result.postings = result.postings.filter((posting) => query.fits!(posting.title));

    // Only postings we don't have yet need the search pages.
    const known = await context.known(result.postings.map((posting) => posting.externalId));
    const missing = new Map(result.postings.filter((posting) => !known.has(posting.externalId)).map((posting) => [posting.externalId, posting]));
    try {
      for (let page = 1; page <= MAX_PAGES && missing.size > 0; page++) {
        const params = paramsFor(asked);
        if (page > 1) params.set("page", String(page));
        const entries = jobPostingsIn(await getText(`https://djinni.co/jobs/?${params}`, { hosts: HOSTS, signal: context.signal, keepMs: HOUR }));
        for (const entry of entries) {
          const url = typeof entry.url === "string" ? entry.url : "";
          const posting = missing.get(idIn(url) ?? "");
          if (!posting) continue;
          const { company, cities, place, remote, salary, expiresAt } = fromJobPosting(entry, posting.externalId, url);
          Object.assign(posting, { company, cities, place, remote, salary, expiresAt });
          missing.delete(posting.externalId);
        }
        if (entries.length < PAGE_SIZE) break;
      }
    } catch (error) {
      // The feed alone is still worth keeping.
      if (!(error instanceof SourceError)) throw error;
      result.warnings.push(`Company names are missing: ${error.message}`);
    }
    return result;
  },
};
