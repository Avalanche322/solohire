import { describe, expect, it } from "vitest";

import { companyKey, sameJob, titleKey } from "@/sources/dedupe";
import { djinniCategory } from "@/sources/djinni";
import { douCategory, douPosting, douTitle } from "@/sources/dou";
import { readFeed } from "@/sources/feed";
import { reasonIn } from "@/sources/fetch";
import { fromJobPosting, jobPostingsIn } from "@/sources/jobposting";
import { languageOf } from "@/sources/language";
import { isPublic, readLink } from "@/sources/manual";
import { parseRobots, robotsAllow } from "@/sources/robots";
import { hasGap, readWithoutGaps } from "@/sources/split";
import { cityKeys, htmlToText } from "@/sources/text";
import type { RawPosting } from "@/sources/types";

const posting = (part: Partial<RawPosting> = {}): RawPosting => ({
  externalId: "1", url: "https://example.com/1", title: "Go Developer", company: "Acme", place: "", cities: [], remote: null, salary: null, description: "", complete: true, postedAt: null, expiresAt: null, ...part,
});

describe("DOU", () => {
  it("takes a title apart", () => {
    expect(douTitle("Lead Backend Engineer (Cards) в Acme, Київ, Варшава (Польща), віддалено")).toMatchObject({ title: "Lead Backend Engineer (Cards)", company: "Acme", cities: ["Київ", "Варшава (Польща)"], remote: true });
    expect(douTitle("Go Developer в Acme, Inc, $3000–4000, Львів")).toMatchObject({ company: "Acme, Inc", cities: ["Львів"], remote: false, salary: { min: 3000, max: 4000, currency: "USD", period: "month" } });
    expect(douTitle("Go Developer в Acme, до $5500")).toMatchObject({ company: "Acme", cities: [], remote: null, salary: { min: null, max: 5500 } });
    expect(douTitle("Go Developer в Acme, за кордоном")).toMatchObject({ cities: [], remote: null, place: "за кордоном" });
  });

  it("keeps one id when a posting is renewed", () => {
    const xml = `<?xml version="1.0"?><rss><channel><item><title>Dev в Acme</title><link>https://jobs.dou.ua/companies/acme/vacancies/42/?utm_source=jobsrss</link><description>&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;</description><pubDate>Mon, 14 Dec 2026 11:57:32 +0200</pubDate><guid>https://jobs.dou.ua/companies/acme/vacancies/42/?1797242252</guid></item></channel></rss>`;
    expect(douPosting(readFeed(xml)[0])).toMatchObject({ externalId: "42", url: "https://jobs.dou.ua/companies/acme/vacancies/42/", description: "Hello & welcome" });
  });

  it("knows the sites' categories by other names", () => {
    expect([douCategory("go"), douCategory("Frontend"), douCategory("kubernetes")]).toEqual(["Golang", "Front End", null]);
    expect([djinniCategory("golang"), djinniCategory("React"), djinniCategory("terraform")]).toEqual(["Golang", "React.js", null]);
  });

  it("reads an empty feed, and says when it isn't a feed", () => {
    expect(readFeed("<rss><channel><title>x</title></channel></rss>")).toEqual([]);
    expect(() => readFeed("<html><body>Sorry</body></html>")).toThrow(/changed/);
  });
});

describe("JobPosting data", () => {
  const page = (data: unknown) => `<html><head><title>Go</title><script type="application/ld+json">{broken</script><script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;
  const job = { "@type": "JobPosting", title: "Go Developer", hiringOrganization: { name: "Acme" }, jobLocationType: "TELECOMMUTE", jobLocation: { address: { addressLocality: "Wrocław", addressCountry: "PL" } }, baseSalary: { currency: "PLN", value: { unitText: "MONTH", minValue: 20000, maxValue: 30000 } }, description: "<p>Text</p>", datePosted: "2026-12-01T00:00:00Z" };

  it("reads the parts, also from a list", () => {
    const [found] = jobPostingsIn(page([job]));
    expect(fromJobPosting(found, "x", "https://a.b")).toMatchObject({ title: "Go Developer", company: "Acme", cities: ["Wrocław"], place: "Wrocław, PL", remote: true, salary: { min: 20000, max: 30000, currency: "PLN", period: "month" }, complete: false });
  });
});

describe("an API's refusal", () => {
  it("gives the API's own reason", () => {
    expect(reasonIn('{"status":"ERROR","error":{"message":"You are not subscribed to this API","code":403}}')).toBe("You are not subscribed to this API");
    expect(reasonIn('{"message":"Invalid API key."}')).toBe("Invalid API key");
    expect(reasonIn("<html>Forbidden</html>")).toBe("");
  });
});

describe("gaps between runs", () => {
  const at = (day: number) => posting({ externalId: String(day), postedAt: new Date(Date.UTC(2026, 11, day)) });
  const since = new Date(Date.UTC(2026, 11, 10));
  const context = { since, known: async () => new Set<string>() };

  it("are only possible in a full feed that doesn't reach back far enough", () => {
    expect(hasGap({ postings: [at(12)], full: true }, since)).toBe(true);
    expect(hasGap({ postings: [at(12), at(9)], full: true }, since)).toBe(false);
    expect(hasGap({ postings: [at(12)], full: false }, since)).toBe(false);
    expect(hasGap({ postings: [at(12)], full: true }, null)).toBe(false);
  });
  it("are closed by narrower requests, or reported", async () => {
    const full = async () => ({ postings: [at(12)], full: true });
    const closed = await readWithoutGaps(full, [async () => ({ postings: [at(11), at(12)], full: false })], context, "go");
    expect(closed.postings.map((entry) => entry.externalId).sort()).toEqual(["11", "12"]);
    expect(closed.warnings).toEqual([]);
    expect((await readWithoutGaps(full, [full], context, "go")).warnings).toHaveLength(1);
  });
});

describe("the same job on two sites", () => {
  it("matches across languages and legal forms", () => {
    expect(sameJob(posting({ company: "Acme LLC", cities: ["Київ", "Львів"] }), posting({ company: "ACME", cities: ["Kyiv"] }))).toBe(true);
    expect(sameJob(posting({ remote: true }), posting({ remote: true, title: "Go Developer (m/f/d)" }))).toBe(true);
  });
  it("stays apart when anything is doubtful", () => {
    expect(sameJob(posting({ cities: ["Warszawa"] }), posting({ cities: ["Kraków"] }))).toBe(false);
    expect(sameJob(posting({ title: "Senior Go Developer", remote: true }), posting({ remote: true }))).toBe(false);
    expect(sameJob(posting({ company: "", remote: true }), posting({ company: "", remote: true }))).toBe(false);
    expect(sameJob(posting({ cities: ["Kyiv"] }), posting())).toBe(false);
  });
  it("normalizes names", () => {
    expect([companyKey("Netguru Sp. z o.o."), titleKey("C++ Developer"), titleKey("C# Developer")]).toEqual(["netguru", "c++ developer", "c# developer"]);
    expect(cityKeys(["Warszawa", "Варшава (Польща)", "Łódź", "Wrocław"])).toEqual(["warsaw", "lodz", "wroclaw"]);
    expect(cityKeys(["Київ", "Чернівці"])).toEqual(["kyiv", "chernivtsi"]);
  });
});

describe("robots.txt", () => {
  const rules = parseRobots("User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow: /api/\nDisallow: /jobs2\nAllow: /api/open\nDisallow: /*,*\n");
  it("follows the rules for everyone, the longest match first", () => {
    expect(["/jobs/rss/", "/api/x", "/api/open/1", "/jobs2", "/a,b"].map((path) => robotsAllow(rules, path))).toEqual([true, false, true, false, false]);
  });
});

describe("text and links", () => {
  it("keeps paragraphs and lists, drops scripts", () => {
    expect(htmlToText("<p>One&nbsp;two</p><ul><li>A</li><li><p>B</p></li></ul><script>x()</script>")).toBe("One two\n\n• A\n• B");
  });
  it("opens only public addresses", async () => {
    expect(["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254", "::1", "fd00::1", "::ffff:10.0.0.1"].map(isPublic)).toEqual(Array(7).fill(false));
    expect(["8.8.8.8", "2606:4700::1111"].map(isPublic)).toEqual([true, true]);
    await expect(readLink("https://127.0.0.1/x")).rejects.toThrow(/public/);
    await expect(readLink("https://localhost/x")).rejects.toThrow(/public/);
    await expect(readLink("https://www.linkedin.com/jobs/view/1")).rejects.toThrow(/LinkedIn/);
    await expect(readLink("https://pl.indeed.com/viewjob?jk=1")).rejects.toThrow(/Indeed/);
  });
});

describe("posting language", () => {
  it("tells the language most of the text is in", () => {
    expect(languageOf("Szukamy doświadczonego Go Developera, który dołączy do naszego zespołu. Wymagania: znajomość Go oraz Kubernetes, doświadczenie w pracy z bazami danych. Oferujemy pracę zdalną i prywatną opiekę medyczną dla Ciebie.")).toBe("pl");
    expect(languageOf("We are looking for a Go developer to join our team. You will work with Kubernetes and PostgreSQL, and you will be part of the platform team. Experience with cloud is a plus. Benefity: karta Multisport.")).toBe("en");
    expect(languageOf("Шукаємо Go розробника до нашої команди. Досвід роботи з Kubernetes та PostgreSQL від 3 років, знання хмарних сервісів буде плюсом. Ми пропонуємо віддалену роботу та гнучкий графік для вас.")).toBe("uk");
    expect(languageOf("Go Developer, Kraków")).toBe("");
  });
});
