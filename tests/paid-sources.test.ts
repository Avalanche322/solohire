import { afterEach, describe, expect, it, vi } from "vitest";

import { cleared, hrefWith, isFiltered } from "@/app/jobs/href";
import { salaryText } from "@/postings/format";
import { filtersSchema } from "@/postings/query";
import { indeed, indeedPage, indeedPeriod } from "@/sources/indeed";
import { linkedin, linkedinAfter, linkedinPostings } from "@/sources/linkedin";
import { plainWords, wantedLanguages } from "@/sources/paid";
import type { SourceContext, SourceQuery } from "@/sources/types";

// Shaped like the services' answers of 20 December 2026.
const onLinkedin = {
  id: 1, linkedin_id: 42, title: "Frontend Engineer", organization: "Acme", url: "https://pl.linkedin.com/jobs/view/42", locations_normalized: ["Krakow, Lesser Poland Voivodeship, Poland"], location_type: null,
  ai_work_arrangement: "Hybrid", date_posted: "2026-12-19T17:34:11.301", date_valid_through: null, description_text: "Text ".repeat(60), ai_salary_currency: "PLN", ai_salary_value: null, ai_salary_min_value: 20000, ai_salary_max_value: 25000, ai_salary_unit_text: "MONTH",
};
const onIndeed = {
  id: 7, job_title: "React Developer", company: "Acme", company_object: { name: "Acme SA" }, url: "https://acme.example/jobs/7", source_url: "https://indeed.com/viewjob?jk=a", location: "00-843 Warszawa", remote: false, hybrid: true,
  description: "Text ".repeat(60), date_posted: "2026-12-18", closed_at: null, min_salary: null, max_salary: null, salary_currency: null, salary_period: null,
};

const query: SourceQuery = { keyword: "react, node.js", titles: ["react", "node.js"], by: "title", excludeWords: ["Java", "C++", "New Grad"], excludeCompanies: ["Spam"], languages: [], excludeLanguages: ["pl", "de", "ru"], experience: [], remoteOnly: false, country: "pl", maxAgeHours: 24 };
const context = (part: Partial<SourceContext> = {}): SourceContext => ({ since: null, known: async () => new Set(), ...part });

/** Answers requests in turn and keeps what was sent. */
function answers(...replies: { status?: number; body: unknown }[]) {
  const sent: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
    const reply = replies[sent.length - 1] ?? replies.at(-1)!;
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  });
  return sent;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("LinkedIn", () => {
  it("reads a posting, with its time as UTC and its pay as approximate", () => {
    const [posting] = linkedinPostings([onLinkedin, { id: 2 }]);
    expect(posting).toMatchObject({ externalId: "42", cities: ["Krakow"], remote: false, complete: true, postedAt: new Date("2026-12-19T17:34:11.301Z"), expiresAt: null });
    const { min, max, currency, period, approx } = posting.salary!;
    expect(salaryText({ salaryMin: min, salaryMax: max, salaryCurrency: currency, salaryPeriod: period, salaryApprox: approx })).toBe("about 20,000–25,000 PLN a month");
    expect(linkedinPostings([{ ...onLinkedin, locations_normalized: ["Poland"], ai_work_arrangement: "Remote Solely" }])[0]).toMatchObject({ cities: [], remote: true });
  });

  it("notices a changed answer", () => {
    expect(linkedinPostings([])).toEqual([]);
    expect(() => linkedinPostings({ items: [] })).toThrow(/changed/);
    expect(() => linkedinPostings([{ name: "x" }])).toThrow(/changed/);
  });

  it("looks back as far as asked, not over what was read, and a week at most", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    const from = (since: string | null, hours: number | null) => linkedinAfter(since ? new Date(since) : null, hours, now).toISOString().slice(0, 16);
    expect([from(null, 24), from("2026-12-20T09:00:00Z", 24), from("2026-12-01T00:00:00Z", 24), from(null, null), from(null, 720)]).toEqual(["2026-12-19T10:00", "2026-12-20T07:00", "2026-12-19T10:00", "2026-12-13T13:00", "2026-12-13T13:00"]);
  });

  it("sends one capped request with the key in a header, and counts what it cost", async () => {
    vi.stubEnv("APIFY_TOKEN", "secret");
    const sent = answers({ status: 201, body: [onLinkedin] });
    let units = 0;
    expect((await linkedin.search(query, context({ onRequest: (used = 1) => void (units += used) }))).postings).toHaveLength(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toMatch(/maxTotalChargeUsd=1\.01$/);
    expect(sent[0].url).not.toContain("secret");
    expect(sent[0].headers.authorization).toBe("Bearer secret");
    expect(sent[0].body).toMatchObject({ titleSearch: ["react", "node.js"], titleExclusionSearch: ["Java", "New Grad"], organizationExclusionSearch: ["Spam"], locationSearch: ["Poland"], aiLanguageFilter: ["English", "Ukrainian"], limit: 200 });
    expect(units).toBe(3);
  });

  it("says when the quota is used up, and needs a key", async () => {
    await expect(linkedin.search(query, context())).rejects.toThrow("APIFY_TOKEN");
    vi.stubEnv("APIFY_TOKEN", "secret");
    answers({ status: 402, body: { error: { type: "x", message: "Monthly usage hard limit exceeded" } } });
    await expect(linkedin.search(query, context())).rejects.toThrow(/quota is used up: Monthly usage hard limit exceeded/);
  });
});

describe("Indeed", () => {
  it("reads a posting and its city, and links to the employer", () => {
    expect(indeedPage({ data: [onIndeed] })).toMatchObject({ count: 1, postings: [{ externalId: "7", company: "Acme SA", url: "https://acme.example/jobs/7", cities: ["Warszawa"], remote: false, salary: null, postedAt: new Date("2026-12-18") }] });
    const places = [["Gdańsk, pomorskie", false], ["zdalnie", true]].map(([location, remote]) => indeedPage({ data: [{ ...onIndeed, location, remote }] }).postings[0]);
    expect(places.map((posting) => [posting.cities, posting.remote])).toEqual([[["Gdańsk"], false], [[], true]]);
    expect(() => indeedPage({ jobs: [] })).toThrow(/changed/);
  });

  it("asks by the day, and only for what was found since the last check", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    expect(indeedPeriod(null, 24, now)).toEqual({ posted_at_gte: "2026-12-19" });
    expect(indeedPeriod(null, null, now)).toEqual({ posted_at_gte: "2026-12-13" });
    expect(indeedPeriod(new Date("2026-12-20T08:00:00Z"), 24, now)).toEqual({ posted_at_gte: "2026-12-19", discovered_at_gte: "2026-12-20T08:00:00.000Z" });
  });

  it("reads page after page, leaves out postings here already and keeps paid pages when a later one fails", async () => {
    vi.stubEnv("THEIRSTACK_API_KEY", "secret");
    const page = (from: number, size: number) => ({ body: { data: Array.from({ length: size }, (_, at) => ({ ...onIndeed, id: from + at })) } });
    let units = 0;
    const count = context({ have: async () => ["7", "x"], onRequest: (used = 1) => void (units += used) });
    const sent = answers(page(100, 25), page(200, 4));
    expect((await indeed.search(query, count)).postings).toHaveLength(29);
    expect(sent.map((request) => request.body.page)).toEqual([0, 1]);
    expect(sent[0].body).toMatchObject({ job_title_or: ["react", "node.js"], job_country_code_or: ["PL"], url_domain_or: ["indeed.com"], job_id_not: [7], job_title_not: ["Java", "New Grad"] });
    expect(units).toBe(29);
    answers(page(100, 25), { status: 402, body: { error: { code: "E-007", title: "Not enough credits" } } });
    const part = await indeed.search(query, count);
    expect(part.postings).toHaveLength(25);
    expect(part.warnings[0]).toMatch(/Only part.*Not enough credits/);
  });
});

describe("what goes into a paid request", () => {
  it("keeps words with signs out and turns languages into ones to ask for", () => {
    expect(plainWords(["Java", "C++", ".NET", "New Grad"])).toEqual(["Java", "New Grad"]);
    expect([wantedLanguages({}), wantedLanguages({ languages: ["en", "uk"], excludeLanguages: ["uk"] })]).toEqual([null, ["en"]]);
  });
});

describe("clearing the Jobs filters", () => {
  it("turns every filter off but keeps the tab and the order", () => {
    const filters = filtersSchema.parse({ q: "react", status: "SAVED", source: "INDEED", days: "1", remote: "1", sort: "fit", id: "p1", show: "100" });
    expect([isFiltered(filters), isFiltered(cleared(filters))]).toEqual([true, false]);
    expect(hrefWith(cleared(filters), {})).toBe("/jobs?status=SAVED&days=7&sort=fit");
  });

  it("starts with the last 7 days and takes many sites", () => {
    const start = filtersSchema.parse({});
    expect([start.days, start.source, isFiltered(start), hrefWith(start, {})]).toEqual(["7", [], false, "/jobs?status=INBOX&days=7"]);
    const two = filtersSchema.parse({ source: ["DOU", "nope", "INDEED"], days: "all" });
    expect([two.source, isFiltered(two), hrefWith(two, {})]).toEqual([["DOU", "INDEED"], true, "/jobs?status=INBOX&source=DOU&source=INDEED&days=all"]);
  });
});
