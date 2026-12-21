import { readFeed, type FeedItem } from "./feed";
import { getText } from "./fetch";
import { readWithoutGaps } from "./split";
import { dateOf, htmlToText, normal } from "./text";
import type { JobSource, RawPosting, Salary } from "./types";

// DOU's own RSS feed of vacancies. Only the feed is read, never the site's pages.

const FEED = "https://jobs.dou.ua/vacancies/feeds/";
/** What a filtered feed holds at most, as seen on 16 December 2026. */
const FULL = 25;
const HOUR = 3_600_000;

const CATEGORIES = [
  "Java", "PHP", ".NET", "C++", "QA", "Project Manager", "Product Manager", "Sales", "HR", "Analyst", "Python", "AI/ML", "Golang", "Embedded",
  "Front End", "Node.js", "Design", "Marketing", "Finance", "DevOps", "Android", "Architect", "Big Data", "Blockchain", "Data Engineer",
  "Data Science", "DBA", "Engineering Manager", "ERP/CRM", "Flutter", "Hardware", "iOS/macOS", "React Native", "Ruby", "Rust", "Salesforce",
  "SAP", "Scala", "Scrum Master", "Security", "SEO", "Support", "SysAdmin", "Technical Writer", "Unity", "Unreal Engine",
];
const ALIASES: Record<string, string> = { go: "Golang", frontend: "Front End", "front end": "Front End", nodejs: "Node.js", node: "Node.js", dotnet: ".NET", ios: "iOS/macOS", sysadmin: "SysAdmin" };

export function douCategory(keyword: string): string | null {
  const key = normal(keyword);
  return ALIASES[key] ?? CATEGORIES.find((category) => normal(category) === key) ?? null;
}

const EXPERIENCE = { JUNIOR: "0-1", MIDDLE: "1-3", SENIOR: "3-5", LEAD: "5plus" } as const;

const MONEY = /[$€₴£]|\b(?:usd|eur|uah|грн)\b/i;
const LEGAL = /^(?:inc|llc|ltd|gmbh|s\.?a|sp\. z o\.?o|corp)\.?$/i;

export function douSalary(part: string): Salary | null {
  const numbers = [...part.matchAll(/\d[\d\s ]*/g)].map((match) => Number(match[0].replace(/[\s ]/g, ""))).filter((value) => value > 0);
  if (numbers.length === 0) return null;
  const currency = /€|eur/i.test(part) ? "EUR" : /₴|грн|uah/i.test(part) ? "UAH" : /£/.test(part) ? "GBP" : "USD";
  if (numbers.length > 1) return { min: numbers[0], max: numbers[1], currency, period: "month" };
  const upTo = /до|up to/i.test(part);
  return { min: upTo ? null : numbers[0], max: upTo || !/від|from/i.test(part) ? numbers[0] : null, currency, period: "month" };
}

/** "Go Developer в Acme, $3000–4000, Київ, віддалено" in its parts. */
export function douTitle(text: string): Pick<RawPosting, "title" | "company" | "cities" | "place" | "remote" | "salary"> {
  const at = text.lastIndexOf(" в ");
  if (at < 0) return { title: text.trim(), company: "", cities: [], place: "", remote: null, salary: null };
  const parts = text.slice(at + 3).split(/,\s+/).map((part) => part.trim()).filter(Boolean);
  let company = parts.shift() ?? "";
  while (parts[0] && LEGAL.test(parts[0])) company += `, ${parts.shift()}`;
  const money = parts.find((part) => MONEY.test(part));
  const places = parts.filter((part) => part !== money);
  const remote = places.some((part) => /^(?:віддалено|remote)$/i.test(part));
  const cities = places.filter((part) => !/^(?:віддалено|remote|за кордоном|abroad)$/i.test(part));
  return { title: text.slice(0, at).trim(), company, cities, place: places.join(", "), remote: remote ? true : cities.length > 0 ? false : null, salary: money ? douSalary(money) : null };
}

export function douPosting(item: FeedItem): RawPosting | null {
  // The feed's guid changes whenever a posting is renewed; the number in its address doesn't.
  const id = /\/vacancies\/(\d+)/.exec(item.link)?.[1];
  if (!id) return null;
  return { ...douTitle(item.title), externalId: id, url: item.link.split("?")[0], description: htmlToText(item.description), complete: true, postedAt: dateOf(item.pubDate), expiresAt: null };
}

export const dou: JobSource = {
  id: "DOU",
  search: (query, context) => {
    const category = query.by === "title" ? null : douCategory(query.keyword);
    const read = async (experience?: keyof typeof EXPERIENCE) => {
      const params = new URLSearchParams(category ? { category } : { search: query.keyword });
      if (experience) params.set("exp", EXPERIENCE[experience]);
      if (query.remoteOnly) params.set("remote", "");
      const items = readFeed(await getText(`${FEED}?${params}`, { hosts: ["jobs.dou.ua"], signal: context.signal, keepMs: HOUR }));
      return { postings: items.flatMap((item) => douPosting(item) ?? []), full: items.length >= FULL };
    };
    const asked = query.experience;
    const bands = asked.length > 0 ? asked : (Object.keys(EXPERIENCE) as (keyof typeof EXPERIENCE)[]);
    if (asked.length === 0) return readWithoutGaps(() => read(), bands.map((band) => () => read(band)), context, query.keyword);
    return Promise.resolve().then(async () => {
      const results = [];
      for (const band of asked) results.push(await readWithoutGaps(() => read(band), [], context, query.keyword));
      const byId = new Map(results.flatMap((result) => result.postings).map((posting) => [posting.externalId, posting]));
      return { postings: [...byId.values()], warnings: [...new Set(results.flatMap((result) => result.warnings))] };
    });
  },
};
