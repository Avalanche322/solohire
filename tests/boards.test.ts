import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db/client";
import type { Source } from "@/generated/prisma/enums";
import { collect } from "@/sources/collect";

// DOU and Djinni from the request to the saved posting. Their answers are invented, in the
// sites' own form; whether the sites still answer so is what `npm run test:live` is for.

const GAP_MS = 1_500;
const HOUR = 3_600_000;
/** One moment for the whole file, in whole seconds as feeds give it. */
const NOW = Math.floor(Date.now() / 1000) * 1000;
const ago = (hours: number) => new Date(NOW - hours * HOUR);

type Item = { title: string; link: string; description?: string; at?: Date };
const feed = (...items: Item[]) =>
  `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Jobs</title>${items.map(({ title, link, description = "<p>Text</p>", at = ago(1) }) => `<item><title>${title}</title><link>${link}</link><description><![CDATA[${description}]]></description><pubDate>${at.toUTCString()}</pubDate></item>`).join("")}</channel></rss>`;

/** Answers for the sites; what isn't given is a 404, as a missing robots.txt is. Returns the addresses asked for. */
function sites(answer: (url: URL) => string | number | undefined): string[] {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    asked.push(decodeURIComponent(url.href.replaceAll("+", " ")));
    const reply = answer(url) ?? 404;
    return typeof reply === "number" ? new Response("", { status: reply }) : new Response(reply);
  });
  return asked;
}

const newSearch = (part = {}) => db.savedSearch.create({ data: { name: "Go", titles: ["Go Developer"], sources: ["DOU", "DJINNI"], ...part } });
const lastRun = () => db.sourceRun.findFirstOrThrow({ orderBy: { startedAt: "desc" } });
const ranBefore = (searchId: string, source: Source, hours: number) => db.sourceRun.create({ data: { searchId, source, ok: true, startedAt: ago(hours), finishedAt: ago(hours) } });
const saved = (externalId: string) => db.posting.findFirstOrThrow({ where: { sources: { some: { externalId } } }, include: { sources: true, searches: true } });
/** Answers kept from the test before, and its robots.txt, are forgotten. */
const forget = () => { for (const kept of Object.values((globalThis as unknown as { jobdeskFetch: Record<string, Map<string, unknown>> }).jobdeskFetch)) kept.clear(); };

beforeEach(async () => {
  await db.job.deleteMany(); await db.posting.deleteMany(); await db.savedSearch.deleteMany();
  forget();
  // The pause between two requests to a site is left out.
  const wait = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, ms?: number, ...rest: []) => wait(run, ms === GAP_MS ? 0 : ms, ...rest)) as typeof setTimeout);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("DOU", () => {
  const link = (id: number) => `https://jobs.dou.ua/companies/acme/vacancies/${id}/?utm_source=jobsrss`;

  it("goes from its feed to saved postings, with what the title says taken apart", async () => {
    const { id } = await newSearch();
    const asked = sites((url) => url.pathname === "/vacancies/feeds/" ? feed(
      { title: "Senior Go Developer в Acme, LLC, $3000–4000, Київ, віддалено", link: link(11), description: "<p>We build payments.</p><ul><li>Go</li></ul>", at: ago(2) },
      { title: "Sales Manager в Acme, Львів", link: link(12) },
    ) : undefined);
    expect(await collect(id, "DOU")).toEqual({ found: 1, added: 1 });
    expect(asked).toEqual(["https://jobs.dou.ua/robots.txt", "https://jobs.dou.ua/vacancies/feeds/?search=Go Developer"]);
    const posting = await saved("11");
    expect(posting).toMatchObject({ title: "Senior Go Developer", company: "Acme, LLC", cities: ["kyiv"], remote: true, salaryMin: 3000, salaryMax: 4000, salaryCurrency: "USD", complete: true, postedAt: ago(2), searches: [{ id }] });
    expect(posting.description).toMatch(/We build payments\.[\s\S]*Go/);
    expect(posting.sources).toMatchObject([{ source: "DOU", url: "https://jobs.dou.ua/companies/acme/vacancies/11/" }]);
    expect(await db.posting.count()).toBe(1);
  });

  it("asks by experience when a full feed doesn't reach the last run, and says when that isn't enough", async () => {
    const { id } = await newSearch({ keywords: ["go"], byTechnology: ["DOU"] });
    await ranBefore(id, "DOU", 10);
    const full = (from: number) => feed(...Array.from({ length: 25 }, (_, index) => ({ title: "Go Developer в Acme, Київ", link: link(from + index) })));
    const asked = sites((url) => {
      if (url.pathname !== "/vacancies/feeds/") return undefined;
      const band = url.searchParams.get("exp");
      return band === null ? full(100) : band === "3-5" ? full(200) : feed({ title: "Go Developer в Acme, Київ", link: link(300) });
    });
    expect(await collect(id, "DOU")).toEqual({ found: 51, added: 51 });
    expect(asked.slice(1).map((url) => url.split("?")[1])).toEqual(["category=Golang", "category=Golang&exp=0-1", "category=Golang&exp=1-3", "category=Golang&exp=3-5", "category=Golang&exp=5plus"]);
    expect((await lastRun()).warning).toContain("“go” has more new postings than the feed shows");
  });

  it("says why it couldn't read the site, and stops there", async () => {
    const { id } = await newSearch();
    const fails = async (answer: Parameters<typeof sites>[0]) => {
      forget();
      const asked = sites(answer);
      await collect(id, "DOU").catch(() => undefined);
      const { ok, error } = await lastRun();
      return { ok, error, requests: asked.length };
    };
    expect(await fails((url) => (url.pathname === "/robots.txt" ? "User-agent: *\nDisallow: /vacancies/feeds/" : feed()))).toEqual({ ok: false, error: "jobs.dou.ua asks programs not to read this page.", requests: 1 });
    expect(await fails((url) => (url.pathname === "/robots.txt" ? undefined : 403))).toEqual({ ok: false, error: "jobs.dou.ua refused the request (403).", requests: 2 });
    expect(await fails((url) => (url.pathname === "/robots.txt" ? undefined : "<html><body>New site</body></html>"))).toMatchObject({ ok: false, error: "The site's feed has changed and can't be read." });
    expect(await db.posting.count()).toBe(0);
  });
});

describe("Djinni", () => {
  const link = (id: number) => `https://djinni.co/jobs/${id}-go-developer/`;
  const page = (...entries: object[]) => `<html><body><script type="application/ld+json">${JSON.stringify(entries)}</script></body></html>`;
  const data = (id: number, company = "Acme") => ({
    "@type": "JobPosting", title: "Go Developer", url: link(id), hiringOrganization: { name: company }, jobLocation: { address: { addressLocality: "Warsaw", addressCountry: "Poland" } }, jobLocationType: "TELECOMMUTE",
    baseSalary: { currency: "USD", value: { minValue: 4000, maxValue: 5000, unitText: "MONTH" } }, datePosted: ago(1).toISOString(), description: "Cut short",
  });

  it("takes the text from its feed, and the company, place and pay from its search page", async () => {
    const { id } = await newSearch({ keywords: ["react"], byTechnology: ["DJINNI"], titles: ["Go Developer"], remoteOnly: true });
    const asked = sites((url) => url.pathname === "/jobs/rss/" ? feed({ title: "Go Developer", link: link(7), description: "<p>The whole text.</p>", at: ago(3) }, { title: "Recruiter", link: link(8) }) : url.pathname === "/jobs/" ? page(data(8, "Other"), data(7)) : undefined);
    expect(await collect(id, "DJINNI")).toEqual({ found: 1, added: 1 });
    expect(asked).toEqual(["https://djinni.co/robots.txt", "https://djinni.co/jobs/rss/?primary_keyword=React.js&employment=remote", "https://djinni.co/jobs/?primary_keyword=React.js&employment=remote"]);
    expect(await saved("7")).toMatchObject({ title: "Go Developer", company: "Acme", cities: ["warsaw"], place: "Warsaw, Poland", remote: true, salaryMin: 4000, salaryMax: 5000, salaryCurrency: "USD", description: "The whole text.", complete: true, postedAt: ago(3) });
    expect((await lastRun()).warning).toBeNull();

    // Known now, so only the feed is read.
    forget();
    asked.length = 0;
    expect(await collect(id, "DJINNI")).toEqual({ found: 1, added: 0 });
    expect(asked.filter((url) => url.includes("/jobs/?"))).toEqual([]);
  });

  it("looks through the search pages until every new posting has its company", async () => {
    const { id } = await newSearch();
    const others = (from: number) => Array.from({ length: 15 }, (_, index) => data(from + index, "Other"));
    const asked = sites((url) => url.pathname === "/jobs/rss/" ? feed({ title: "Go Developer", link: link(7) }) : url.pathname !== "/jobs/" ? undefined : url.searchParams.get("page") === "2" ? page(...others(200).slice(1), data(7)) : page(...others(100)));
    await collect(id, "DJINNI");
    expect((await saved("7")).company).toBe("Acme");
    expect(asked.filter((url) => url.includes("/jobs/?"))).toEqual(["https://djinni.co/jobs/?all_keywords=Go Developer", "https://djinni.co/jobs/?all_keywords=Go Developer&page=2"]);
  });

  it("keeps the feed's postings when the search page fails, and says what is missing", async () => {
    const { id } = await newSearch();
    sites((url) => url.pathname === "/jobs/rss/" ? feed({ title: "Go Developer", link: link(7) }) : url.pathname === "/jobs/" ? 500 : undefined);
    expect(await collect(id, "DJINNI")).toEqual({ found: 1, added: 1 });
    expect(await saved("7")).toMatchObject({ company: "", complete: true });
    expect(await lastRun()).toMatchObject({ ok: true, error: null, warning: "Company names are missing: djinni.co answered with an error (500)." });
  });
});
