import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { db } from "@/db/client";
import { dailySlot, isDue } from "@/jobs/due";
import { defineJob, enqueue, pump, recoverJobs, shortError } from "@/jobs/queue";
import { borrowScore } from "@/ai/score";
import { setStatus } from "@/app/jobs/actions";
import { startFor } from "@/applications/store";
import { moreText } from "@/postings/format";
import { filtersSchema, listPostings, toScore } from "@/postings/query";
import { collect, keepFitting, requestsFor } from "@/sources/collect";
import { groupAll } from "@/sources/groups";
import { fillTitleWords, savePosting } from "@/sources/save";
import { SourceError, type RawPosting } from "@/sources/types";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const posting = (part: Partial<RawPosting> = {}): RawPosting => ({
  externalId: "1", url: "https://example.com/1", title: "Go Developer", company: "Acme", place: "Kyiv", cities: ["Kyiv"], remote: null, salary: null, description: "Text", complete: true, postedAt: new Date(), expiresAt: null, ...part,
});
const newSearch = (part = {}) => db.savedSearch.create({ data: { name: "Go", keywords: ["go"], sources: ["DOU", "DJINNI"], ...part } });
const reads = (...postings: RawPosting[]) => async () => ({ postings, warnings: [] });

beforeEach(async () => {
  await db.job.deleteMany();
  await db.posting.deleteMany();
  await db.savedSearch.deleteMany();
});

describe("collecting", () => {
  it("adds nothing the second time", async () => {
    const { id } = await newSearch();
    expect(await collect(id, "DOU", reads(posting(), posting({ externalId: "2", title: "Rust Developer" })))).toEqual({ found: 2, added: 2 });
    expect(await collect(id, "DOU", reads(posting()))).toEqual({ found: 1, added: 0 });
    expect(await db.posting.count()).toBe(2);
  });

  it("shows a job from two sites once, also when both arrive together", async () => {
    const { id } = await newSearch();
    await Promise.all([collect(id, "DOU", reads(posting({ cities: ["Київ"] }))), collect(id, "DJINNI", reads(posting({ externalId: "d1", company: "Acme LLC" })))]);
    const [only, ...rest] = await db.posting.findMany({ include: { sources: true } });
    expect(rest).toEqual([]);
    expect(only.sources.map((source) => source.source).sort()).toEqual(["DJINNI", "DOU"]);
  });

  it("keeps two postings of one site apart", async () => {
    const { id } = await newSearch();
    await collect(id, "DOU", reads(posting(), posting({ externalId: "2" })));
    expect(await db.posting.count()).toBe(2);
  });

  it("links a posting another search already read", async () => {
    const [first, second] = [await newSearch(), await newSearch()];
    await collect(first.id, "DJINNI", reads(posting()));
    await collect(second.id, "DJINNI", async (_, context) => {
      expect(await context.known(["1", "9"])).toEqual(new Set(["1"]));
      return { postings: [], warnings: [] };
    });
    expect((await listPostings(filtersSchema.parse({ search: second.id }))).total).toBe(1);
  });

  it("records a failure, keeps what came before it and doesn't count as a success", async () => {
    const { id } = await newSearch({ keywords: ["go", "rust"] });
    await expect(collect(id, "DOU", async ({ keyword }) => { if (keyword === "rust") throw new SourceError("Refused."); return { postings: [posting()], warnings: [] }; })).rejects.toThrow("Refused.");
    expect(await db.sourceRun.findFirst()).toMatchObject({ ok: false, error: "Refused.", added: 1 });
    await collect(id, "DOU", async (_, context) => { expect(context.since).toBeNull(); return { postings: [], warnings: [] }; });
  });
});

describe("searching by job title", () => {
  it("asks each site for the titles or the technologies, and for the titles when there are no technologies", () => {
    const search = { titles: ["AI Engineer"], keywords: ["ai", "llm"], byTechnology: ["DJINNI"] };
    expect(requestsFor(search, "DOU")).toEqual([{ keyword: "AI Engineer", by: "title" }]);
    expect(requestsFor(search, "DJINNI").map((asked) => asked.keyword)).toEqual(["ai", "llm"]);
    expect(requestsFor({ ...search, keywords: [] }, "DJINNI")).toEqual([{ keyword: "AI Engineer", by: "title" }]);
    // A search saved before titles keeps working as it did.
    expect(requestsFor({ ...search, titles: [] }, "DOU").map((asked) => asked.by)).toEqual(["technology", "technology"]);
  });

  it("keeps only postings whose title fits, also ones another search found first", async () => {
    const other = await newSearch();
    await collect(other.id, "DOU", reads(posting({ externalId: "pm", title: "AI Product Manager" })));
    const { id } = await newSearch({ titles: ["AI Engineer"], keywords: ["ai"], byTechnology: ["DOU"] });
    const asked: unknown[] = [];
    await collect(id, "DOU", async (query, context) => {
      asked.push([query.keyword, query.by, query.fits?.("Senior AI Engineer"), query.fits?.("AI Video Creator")]);
      await context.known(["pm"]);
      return { postings: [posting({ externalId: "eng", title: "Middle AI/ML Engineer" }), posting({ externalId: "sales", title: "Sales Manager (AI)" })], warnings: [] };
    });
    expect(asked).toEqual([["ai", "technology", true, false]]);
    expect((await listPostings(filtersSchema.parse({ search: id }))).postings.map((entry) => entry.title)).toEqual(["Middle AI/ML Engineer"]);
    expect(await db.posting.count({ where: { title: "Sales Manager (AI)" } })).toBe(0);
  });

  it("takes postings that no longer fit out of the search, but keeps saved ones and the postings themselves", async () => {
    const { id } = await newSearch();
    await collect(id, "DOU", reads(posting({ externalId: "a", title: "AI Engineer" }), posting({ externalId: "b", title: "AI Product Manager" }), posting({ externalId: "c", title: "AI Video Creator" })));
    await db.posting.updateMany({ where: { title: "AI Video Creator" }, data: { status: "SAVED" } });
    await db.savedSearch.update({ where: { id }, data: { titles: ["AI Engineer"] } });
    expect(await keepFitting(id)).toBe(1);
    const titles = (await db.posting.findMany({ where: { searches: { some: { id } } }, orderBy: { title: "asc" } })).map((entry) => entry.title);
    expect(titles).toEqual(["AI Engineer", "AI Video Creator"]);
    expect(await db.posting.count()).toBe(3);
  });
});

describe("the list", () => {
  it("applies a search's fine filters without holding gaps against a posting", async () => {
    const { id } = await newSearch({ excludeWords: ["intern"], cities: ["Київ"] });
    await collect(id, "DOU", reads(
      posting({ externalId: "kyiv" }), posting({ externalId: "lviv", title: "A", cities: ["Львів"] }), posting({ externalId: "remote", title: "B", cities: ["Львів"], remote: true }),
      posting({ externalId: "unknown", title: "C", cities: [] }), posting({ externalId: "intern", title: "Go Intern" }),
    ));
    const { postings } = await listPostings(filtersSchema.parse({}));
    expect(postings.map((entry) => entry.title).sort()).toEqual(["B", "C", "Go Developer"]);
  });

  it("shows postings without a search, and ignores nonsense in the address", async () => {
    await savePosting("MANUAL", posting(), null);
    expect((await listPostings(filtersSchema.parse({ status: "x", show: "lots", source: ["?"] }))).total).toBe(1);
  });
});

describe("jobs", () => {
  const done = async (id: string) => { for (let i = 0; i < 100; i++) { const job = await db.job.findUniqueOrThrow({ where: { id } }); if (job.finishedAt) return job; await new Promise((resolve) => setTimeout(resolve, 20)); } throw new Error("not finished"); };

  it("keep their result or their error", async () => {
    const job = defineJob({ type: "t-half", payload: z.number(), run: async (value) => { if (value % 2) throw new Error("Odd."); return value / 2; } });
    expect(await done(await enqueue(job, 4, { lane: "t" }))).toMatchObject({ status: "DONE", result: 2 });
    expect(await done(await enqueue(job, 3, { lane: "t" }))).toMatchObject({ status: "FAILED", error: "Odd." });
  });

  it("run one at a time in a lane, and once per key", async () => {
    let now = 0; let most = 0;
    const job = defineJob({ type: "t-slow", payload: z.number(), run: async () => { most = Math.max(most, ++now); await new Promise((resolve) => setTimeout(resolve, 40)); now--; return null; } });
    const ids = await Promise.all([1, 2, 3].map((value) => enqueue(job, value, { lane: "s", key: value === 3 ? "k2" : "k1" })));
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) await done(id);
    expect(most).toBe(1);
  });

  it("go on after a restart", async () => {
    defineJob({ type: "t-after", payload: z.number(), run: async () => "ok" });
    const running = await db.job.create({ data: { type: "t-after", lane: "r", payload: 0, status: "RUNNING" } });
    const waiting = await db.job.create({ data: { type: "t-after", lane: "r", payload: 0 } });
    await recoverJobs();
    await pump("r");
    expect(await done(running.id)).toMatchObject({ status: "FAILED", error: expect.stringContaining("restarted") });
    expect(await done(waiting.id)).toMatchObject({ status: "DONE", result: "ok" });
  });
});

describe("the schedule", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const ago = (hours: number, ok: boolean | null) => ({ startedAt: new Date(now.getTime() - hours * 3_600_000), ok });
  it("waits per source, and tries failures again sooner", () => {
    expect([isDue("DOU", null, now), isDue("DOU", ago(3, true), now), isDue("DOU", ago(4, true), now), isDue("DOU", ago(1, false), now), isDue("DOU", ago(9, null), now)]).toEqual([true, false, true, true, false]);
  });

  it("reads LinkedIn once a day at the chosen hour, failed or not", () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 30);
    const last = (startedAt: Date, ok: boolean) => ({ startedAt, ok });
    expect(dailySlot(at(16, 8), 9)).toEqual(new Date(2026, 11, 15, 9));
    expect(dailySlot(at(16, 10), 9)).toEqual(new Date(2026, 11, 16, 9));
    expect([
      isDue("LINKEDIN", last(at(16, 9), true), at(16, 20), 9),
      isDue("LINKEDIN", last(at(16, 9), false), at(16, 20), 9),
      isDue("LINKEDIN", last(at(15, 9), true), at(16, 8), 9),
      isDue("LINKEDIN", last(at(15, 9), true), at(16, 9), 9),
      isDue("LINKEDIN", last(at(14, 20), true), at(16, 7), 9),
    ]).toEqual([false, false, false, true, true]);
  });
});

describe("text read later", () => {
  it("fills in a posting a list gave without its text", async () => {
    const search = await newSearch({ sources: ["DJINNI"] });
    const card = posting({ externalId: "jj1", description: "", complete: false, expiresAt: new Date("2027-01-01") });
    await collect(search.id, "DJINNI", reads(card));
    let waiting: string[] = [];
    const text = "We are looking for a Go developer to join our team. You will work with Kubernetes and PostgreSQL and be part of the platform team, with experience in cloud as a plus for you. ".repeat(2);
    await collect(search.id, "DJINNI", async (_, context) => {
      waiting = (await context.incomplete?.()) ?? [];
      return { postings: [{ ...card, description: text, complete: true, expiresAt: new Date("2027-02-01") }], warnings: [] };
    });
    expect(waiting).toEqual([card.url]);
    expect(await db.posting.findFirst({ select: { complete: true, language: true, expiresAt: true } })).toEqual({ complete: true, language: "en", expiresAt: new Date("2027-02-01") });
  });
});

describe("closed postings", () => {
  it("leave the inbox but stay where they were saved", async () => {
    const search = await newSearch();
    await collect(search.id, "DOU", reads(posting({ externalId: "open", title: "Open Role" }), posting({ externalId: "gone", title: "Gone Role", company: "Other", expiresAt: new Date(Date.now() - 60_000) })));
    const titles = async (status: string) => (await listPostings(filtersSchema.parse({ status }))).postings.map((entry) => entry.title);
    expect(await titles("INBOX")).toEqual(["Open Role"]);
    await db.posting.updateMany({ where: { title: "Gone Role" }, data: { status: "SAVED" } });
    expect(await titles("SAVED")).toEqual(["Gone Role"]);
  });
});

describe("posting language", () => {
  it("hides postings in a left-out language and keeps ones it can't tell", async () => {
    const polish = "Szukamy doświadczonego programisty, który dołączy do naszego zespołu. Wymagania: znajomość Go oraz doświadczenie w pracy z bazami danych. Oferujemy pracę zdalną dla Ciebie i opiekę medyczną.";
    const english = "We are looking for a Go developer to join our team. You will work with Kubernetes and PostgreSQL and be part of the platform team, with experience in cloud as a plus for you.";
    const search = await newSearch({ sources: ["DJINNI"] });
    expect(search.excludeLanguages).toEqual(["pl"]);
    await collect(search.id, "DJINNI", reads(posting({ externalId: "pl", description: polish }), posting({ externalId: "en", title: "Rust Developer", description: english }), posting({ externalId: "short", title: "Zig Developer", company: "Other" })));
    const titles = async () => (await listPostings(filtersSchema.parse({ search: search.id }))).postings.map((entry) => entry.title).sort();
    expect(await titles()).toEqual(["Rust Developer", "Zig Developer"]);
    await db.savedSearch.update({ where: { id: search.id }, data: { excludeLanguages: [], languages: ["pl"] } });
    expect(await titles()).toEqual(["Go Developer", "Zig Developer"]);
    expect((await db.posting.findMany({ orderBy: { title: "asc" }, select: { language: true } })).map((row) => row.language)).toEqual(["pl", "en", ""]);
  });
});

describe("a failed job's error", () => {
  it("keeps the end of a long message, where Prisma gives the reason", () => {
    const long = `Invalid \`prisma.posting.updateMany()\` invocation:\n${"x".repeat(5000)}\nUnknown argument \`scoreBreakdown\`.`;
    const kept = shortError(long);
    expect(kept.length).toBeLessThanOrEqual(1010);
    expect(kept).toMatch(/^Invalid `prisma\.posting\.updateMany\(\)`/);
    expect(kept).toMatch(/Unknown argument `scoreBreakdown`\.$/);
    expect(shortError("Short.")).toBe("Short.");
  });
});

describe("LinkedIn and Indeed", () => {
  const body = `${Array.from({ length: 60 }, (_, at) => `word${at}`).join(" ")}`;

  it("are asked once for all titles, with what narrows a paid request, and count postings", async () => {
    const search = await newSearch({ sources: ["LINKEDIN"], titles: ["frontend", "react"], excludeWords: ["Java"], excludeCompanies: ["Spam Inc"], maxAgeHours: 24 });
    const asked: unknown[] = [];
    await collect(search.id, "LINKEDIN", async (query, context) => { asked.push(query); context.onRequest?.(7); return { postings: [], warnings: [] }; });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ titles: ["frontend", "react"], excludeWords: ["Java"], excludeCompanies: ["Spam Inc"], maxAgeHours: 24, excludeLanguages: ["pl"] });
    expect((await db.sourceRun.findFirst())?.requests).toBe(7);
  });

  it("ask each its own age", async () => {
    const search = await newSearch({ sources: ["LINKEDIN", "INDEED"], titles: ["frontend"], maxAgeHours: 24, indeedMaxAgeHours: 96 });
    const asked: { maxAgeHours?: number | null }[] = [];
    for (const source of ["LINKEDIN", "INDEED"] as const) await collect(search.id, source, async (query) => { asked.push(query); return { postings: [], warnings: [] }; });
    expect(asked.map((query) => query.maxAgeHours)).toEqual([24, 96]);
  });

  it("knows which postings are here already", async () => {
    const search = await newSearch({ sources: ["INDEED"], titles: ["go"] });
    await collect(search.id, "INDEED", reads(posting({ externalId: "77" })));
    let have: string[] = [];
    await collect(search.id, "INDEED", async (_, context) => { have = (await context.have?.()) ?? []; return { postings: [], warnings: [] }; });
    expect(have).toEqual(["77"]);
  });

  it("joins one job posted per city and keeps another job of the same title apart", async () => {
    const { id } = await newSearch({ titles: ["go"] });
    await collect(id, "LINKEDIN", reads(
      posting({ externalId: "a", cities: ["Kraków"], place: "Kraków", description: body }), posting({ externalId: "b", cities: ["Gdańsk"], place: "Gdańsk", description: `${body} ` }),
      posting({ externalId: "c", description: body.replaceAll("word1", "other") }),
    ));
    const rows = await db.posting.findMany({ orderBy: { createdAt: "asc" }, include: { sources: true } });
    expect(rows.map((row) => row.sources.length)).toEqual([2, 1]);
    expect(rows[0]).toMatchObject({ cities: ["krakow", "gdansk"], place: "Kraków; Gdańsk" });
    await collect(id, "LINKEDIN", reads(posting({ externalId: "d", cities: [], place: "Poland", description: body })));
    expect((await db.posting.findUnique({ where: { id: rows[0].id } }))?.cities).toEqual([]);
  });

  it("hides left-out words only when whole, and left-out companies", async () => {
    const search = await newSearch({ excludeWords: ["Java", "Go", "C++", ".NET", "New Grad"], excludeCompanies: ["Spam"] });
    const titles = ["JavaScript Developer", "Java Developer", "Java17 Developer", "Django Developer", "Go Engineer", "C++ Developer", "ASP.NET Developer", "Engineer, New Grad", "New Product Engineer"];
    await collect(search.id, "DOU", reads(...titles.map((title, at) => posting({ externalId: `t${at}`, title })), posting({ externalId: "s", title: "React Developer", company: "Spam Ltd" })));
    const shown = async () => (await listPostings(filtersSchema.parse({ search: search.id }))).postings.map((entry) => entry.title).sort();
    expect(await shown()).toEqual(["Django Developer", "JavaScript Developer", "New Product Engineer"]);
    await db.posting.updateMany({ data: { titleWords: [] } });
    expect(await fillTitleWords()).toBe(10);
    expect(await shown()).toHaveLength(3);
  });

  it("shows the last 24 hours, by the day for Indeed", async () => {
    const { id } = await newSearch();
    const now = Date.now();
    const yesterday = new Date(`${new Date(now - 86_400_000).toISOString().slice(0, 10)}T00:00:00Z`);
    await collect(id, "DOU", reads(posting({ externalId: "new", title: "New", postedAt: new Date(now - 3_600_000) }), posting({ externalId: "old", title: "Old", postedAt: new Date(now - 50 * 3_600_000) })));
    await collect(id, "INDEED", reads());
    await savePosting("INDEED", posting({ externalId: "i", title: "Indeed", postedAt: yesterday }), id);
    expect((await listPostings(filtersSchema.parse({ days: "1" }))).postings.map((entry) => entry.title).sort()).toEqual(["Indeed", "New"]);
  });
});

describe("postings with one description", () => {
  const body = (except = "") => Array.from({ length: 80 }, (_, at) => `word${at}`).join(" ").replace("word5 ", `word5${except} `);
  const three = [
    posting({ externalId: "mid", title: "Mid Node Developer", description: body(), postedAt: new Date(Date.now() - 2000) }),
    posting({ externalId: "senior", title: "Senior Node Developer", description: body("x"), postedAt: new Date(Date.now() - 1000) }),
    posting({ externalId: "golang", title: "Golang Developer", description: body(), postedAt: new Date() }),
  ];
  const list = async (part = {}) => listPostings(filtersSchema.parse(part));

  it("share a card, each still filtered by itself", async () => {
    const search = await newSearch();
    await collect(search.id, "DJINNI", reads(...three, posting({ externalId: "other", title: "Node Developer", company: "Else", description: body() })));
    expect(await db.posting.count()).toBe(4);
    const { total, postings } = await list();
    expect(total).toBe(2);
    expect(postings.find((entry) => entry.company === "Acme")).toMatchObject({ title: "Golang Developer", more: [{ title: "Senior Node Developer" }, { title: "Mid Node Developer" }] });
    // A left-out title doesn't take the others with it.
    await db.savedSearch.update({ where: { id: search.id }, data: { excludeWords: ["Golang"] } });
    expect((await list()).postings.find((entry) => entry.company === "Acme")).toMatchObject({ title: "Senior Node Developer", more: [{ title: "Mid Node Developer" }] });
  });

  it("are grouped once their full text is read, and for what was saved before", async () => {
    const search = await newSearch();
    await collect(search.id, "DJINNI", reads(three[0], { ...three[1], description: "", complete: false }));
    expect((await list()).total).toBe(2);
    await collect(search.id, "DJINNI", reads(three[1]));
    expect((await list()).total).toBe(1);
    for (const { id } of await db.posting.findMany()) await db.posting.update({ where: { id }, data: { groupKey: id } });
    expect((await list()).total).toBe(2);
    expect([await groupAll(), await groupAll()]).toEqual([1, 0]);
    expect((await list()).total).toBe(1);
  });

  const byId = (externalId: string) => db.posting.findFirstOrThrow({ where: { sources: { some: { externalId } } } });
  const statuses = async () => (await db.posting.findMany({ orderBy: { createdAt: "asc" }, select: { status: true } })).map((row) => row.status);

  it("move together, and applying to one takes the others out of the inbox", async () => {
    const search = await newSearch();
    await collect(search.id, "DJINNI", reads(...three));
    const { id } = await byId("mid");
    await startFor(id);
    expect(await statuses()).toEqual(["SAVED", "SAVED", "SAVED"]);
    expect([(await list()).total, await db.application.count()]).toEqual([0, 1]);
    // The one applied to stands for them, though it isn't the newest.
    expect(await list({ status: "SAVED" })).toMatchObject({ total: 1, postings: [{ id, more: [{ title: "Golang Developer" }, { title: "Senior Node Developer" }] }] });
    await setStatus((await byId("golang")).id, "DISMISSED");
    expect(await statuses()).toEqual(["DISMISSED", "DISMISSED", "DISMISSED"]);
  });

  it("count a copy as a duplicate, and it goes where its group is", async () => {
    const search = await newSearch();
    const run = async (...found: RawPosting[]) => { await collect(search.id, "DJINNI", reads(...found)); return db.sourceRun.findFirstOrThrow({ orderBy: { startedAt: "desc" } }); };
    expect(await run(three[0], three[1], posting({ externalId: "else", title: "Rust Developer" }))).toMatchObject({ found: 3, added: 2, duplicates: 1 });
    await setStatus((await byId("mid")).id, "DISMISSED");
    expect(await run(three[2], three[0])).toMatchObject({ found: 2, added: 0, duplicates: 1 });
    expect(await byId("golang")).toMatchObject({ status: "DISMISSED", seenAt: expect.any(Date) });
    expect((await list()).total).toBe(1);
  });

  it("may differ in a few words under one title, but not under two", async () => {
    const search = await newSearch();
    // 72 of 80 words the same: 82% of all their words.
    const near = body().replace(/word7\d/g, (word) => (word < "word78" ? `${word}x` : word));
    await collect(search.id, "DJINNI", reads(three[0], { ...three[0], externalId: "city", description: near }, { ...three[1], description: near.replace("word1 ", "one ") }));
    const [mid, city, senior] = await Promise.all(["mid", "city", "senior"].map(byId));
    expect(city.groupKey).toBe(mid.groupKey);
    // The senior one is like the second, whose text it shares, so it's checked against that.
    expect(senior.groupKey).toBe(mid.groupKey);
    await collect(search.id, "DJINNI", reads(posting({ externalId: "far", title: "Lead Node Developer", description: body().replace(/word6\d/g, (word) => `${word}y`) }), posting({ externalId: "farther", title: "Mid Node Developer", description: body().replace(/word[2-5]\d/g, (word) => `${word}z`) })));
    expect(new Set([(await byId("far")).groupKey, (await byId("farther")).groupKey, mid.groupKey]).size).toBe(3);
  });

  it("go by the title until the text is read, and part when it's another job's", async () => {
    const search = await newSearch();
    const bare = (externalId: string) => posting({ externalId, title: "Lead Developer", description: "", complete: false });
    const other = Array.from({ length: 80 }, (_, at) => `other${at}`).join(" ");
    await collect(search.id, "DJINNI", reads(bare("a"), bare("b"), bare("c")));
    expect((await list()).total).toBe(1);
    await collect(search.id, "DJINNI", reads({ ...bare("a"), description: body(), complete: true }));
    expect((await list()).total).toBe(1);
    await setStatus((await byId("a")).id, "DISMISSED");
    // "b" turns out to be another job, so the dismissal wasn't about it; "c" is the same one.
    await collect(search.id, "DJINNI", reads({ ...bare("b"), description: other, complete: true }, { ...bare("c"), description: body(), complete: true }));
    expect([(await byId("a")).status, (await byId("b")).status, (await byId("c")).status]).toEqual(["DISMISSED", "INBOX", "DISMISSED"]);
    expect(await byId("b")).toMatchObject({ seenAt: null });
    // A title alone never dismisses a new one.
    await collect(search.id, "DJINNI", reads({ ...bare("d"), title: "Mid Developer" }));
    await setStatus((await byId("d")).id, "DISMISSED");
    await collect(search.id, "DJINNI", reads({ ...bare("e"), title: "Mid Developer" }));
    expect((await byId("e")).status).toBe("INBOX");
  });

  it("are scored once, and applying to a copy takes that score", async () => {
    const search = await newSearch();
    await collect(search.id, "DJINNI", reads(...three));
    const { id } = await byId("mid");
    expect(await toScore(filtersSchema.parse({}))).toEqual([(await byId("golang")).id]);
    await db.posting.update({ where: { id }, data: { score: 80, scoredAt: new Date(), scoredBy: "Claude", scoreLines: [], requirements: [] } });
    expect(await toScore(filtersSchema.parse({}))).toEqual([]);
    expect((await list()).postings).toMatchObject([{ id, score: 80 }]);
    await borrowScore((await byId("golang")).id);
    expect(await byId("golang")).toMatchObject({ score: 80, scoredBy: "Claude", requirements: [] });
  });

  it("that were decided on apart before are settled: saved wins", async () => {
    const search = await newSearch();
    await collect(search.id, "DJINNI", reads(...three));
    await db.posting.update({ where: { id: (await byId("mid")).id }, data: { status: "DISMISSED" } });
    await db.posting.update({ where: { id: (await byId("senior")).id }, data: { status: "SAVED" } });
    expect(await groupAll()).toBe(0);
    expect(await statuses()).toEqual(["SAVED", "SAVED", "SAVED"]);
  });

  it("say what else is in the group", () => {
    const at = (title: string, ...cities: string[]) => ({ title, cities });
    expect(moreText(at("Dev", "warsaw"), [at("Senior Dev", "warsaw"), at("senior dev"), at("Dev")])).toBe("3 more of this job: Senior Dev");
    expect(moreText(at("Dev", "warsaw"), [at("Dev", "krakow"), at("dev", "nowy sacz")])).toBe("2 more of this job: Krakow, Nowy Sacz");
    expect(moreText(at("Dev"), [at("Dev")])).toBe("1 more of this job");
  });
});
