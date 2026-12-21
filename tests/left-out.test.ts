import { beforeEach, describe, expect, it, vi } from "vitest";

import { keepAnyway, setStatus } from "@/app/jobs/actions";
import { saveProfile } from "@/app/profile/actions";
import { db } from "@/db/client";
import { EMPTY_PROFILE, profileSchema } from "@/domain/profile";
import { filtersSchema, listPostings, postedDays, toScore } from "@/postings/query";
import { mentionsIn, mineFrom, technologyOf } from "@/sources/left-out";
import { fillMentions, savePosting } from "@/sources/save";
import type { RawPosting } from "@/sources/types";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const SKILLS = ["JavaScript", "TypeScript", "Python", "Node.js", "NestJS", "Express", "React", "React Native"];
const mine = mineFrom(SKILLS);
/** What a text says of the technologies: "!" where it hides the posting. */
const read = (description: string, title = "Software Engineer", own = mine) => mentionsIn({ title, description }, own).map((found) => `${found.hides ? "!" : ""}${found.technology} ${found.reason}`);

describe("left-out technologies in a posting's text", () => {
  it("hide when the job needs them", () => {
    expect(read("Requirements:\n- Advanced expertise in C#/.NET")).toEqual(["!dotnet required"]);
    expect(read("Strong hands-on experience with Java and Spring Boot.")).toEqual(["!java required"]);
    expect(read("Вимоги:\n- Знання PHP та готовність працювати з існуючим PHP-кодом.")).toEqual(["!php required"]);
    expect(read("- Experience with Kotlin or Java for Android development")).toEqual(["!java others", "!kotlin others"]);
  });

  it("hide in a choice with more of others' languages than yours, and not otherwise", () => {
    expect(read("- Strong in Go, Rust or TypeScript")).toEqual(["!go mostly"]);
    expect(read("- 5+ years of experience with at least one modern language (Go, C#, C/C++, Python)")).toEqual(["!dotnet mostly", "!cpp mostly", "!go mostly"]);
    expect(read("- Strong experience with Java or Node.js")).toEqual([]);
    expect(read("- Experience with Java, Go, Python or TypeScript")).toEqual([]);
  });

  it("don't count when optional, in an address or inside another word", () => {
    expect(read("- Experience with Java is a plus")).toEqual([]);
    expect(read("Nice to have:\n- Go\n- Strong Kotlin skills")).toEqual([]);
    expect(read("Strong JavaScript and Java Script experience. Write to jobs@acme.net or see acme.net. You will go far, go to the office.")).toEqual([]);
  });

  it("are worth a look when the title is yours or the wording is weak", () => {
    expect(read("Requirements:\n- Solid Java experience", "Senior React Developer")).toEqual(["java title"]);
    expect(read("Requirements:\n- Solid Java experience\nNice to have:\n- Java 21")).toEqual(["java contradicts"]);
    expect(read("- Familiarity with Scala")).toEqual(["scala weak"]);
    expect(read("About the project:\nOur older services are written in Ruby and moved step by step")).toEqual(["ruby elsewhere"]);
  });

  it("follow the profile's languages", () => {
    expect(read("- Strong experience with Java, Kotlin, Python or Node.js")).toEqual([]);
    expect(read("- Strong experience with Java, Kotlin, Python or Node.js", "Software Engineer", mineFrom(["Rust"]))).toEqual(["!java others", "!kotlin others"]);
    expect(mineFrom(SKILLS).key).not.toBe(mineFrom(["Python"]).key);
    expect(["C#", ".NET", "Golang", "go", "C++", "Intern", "New Grad", "Embedded", "JavaScript"].map(technologyOf)).toEqual(["dotnet", "dotnet", "go", "go", "cpp", undefined, undefined, undefined, undefined]);
  });
});

describe("postings left out by their text", () => {
  const raw = (id: string, title: string, description: string, part: Partial<RawPosting> = {}): RawPosting => ({ externalId: id, url: `https://example.com/${id}`, title, company: `Company ${id}`, place: "", cities: [], remote: null, salary: null, description, complete: true, postedAt: new Date(), expiresAt: null, ...part });
  const newSearch = (excludeWords: string[], part = {}) => db.savedSearch.create({ data: { name: "S", titles: [], keywords: [], cities: [], experience: [], sources: ["DOU"], excludeLanguages: [], excludeWords, ...part } });
  const titles = async (status: string, search?: string) => (await listPostings(filtersSchema.parse({ status, search }))).postings.map((posting) => posting.title).sort();
  const idOf = async (title: string) => (await db.posting.findFirstOrThrow({ where: { title } })).id;
  const java = "Requirements:\n- Strong Java experience";

  beforeEach(async () => {
    await db.posting.deleteMany();
    await db.savedSearch.deleteMany();
    const data = profileSchema.parse({ ...EMPTY_PROFILE, skillGroups: [{ name: "", skills: SKILLS }] });
    await db.profile.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
  });

  it("go to a tab of their own with the reason, also ones left out by title", async () => {
    const { id } = await newSearch(["Java", "Intern"], { cities: ["Kraków"] });
    await savePosting("DOU", raw("a", "Needs it", java), id);
    await savePosting("DOU", raw("b", "Intern", "Text"), id);
    await savePosting("DOU", raw("c", "Optional", "- Java is a plus"), id);
    await savePosting("DOU", raw("d", "Weak", "- Familiarity with Java"), id);
    await savePosting("DOU", raw("e", "Elsewhere", java, { cities: ["Gdańsk"] }), id);
    expect(await titles("INBOX")).toEqual(["Optional", "Weak"]);
    for (const search of [undefined, id]) expect(await titles("LEFT_OUT", search)).toEqual(["Intern", "Needs it"]);
    const { postings } = await listPostings(filtersSchema.parse({ status: "LEFT_OUT" }));
    expect(postings.find((posting) => posting.title === "Needs it")?.notes).toEqual([{ name: "Java", hides: true, why: "The job asks for it", line: "Strong Java experience" }]);
    expect((await listPostings(filtersSchema.parse({}))).postings.find((posting) => posting.title === "Weak")?.notes).toMatchObject([{ name: "Java", hides: false }]);
    expect(await postedDays(null)).toHaveLength(2);
    expect(await toScore(filtersSchema.parse({ status: "LEFT_OUT" }))).toEqual([]);
    expect(await toScore(filtersSchema.parse({}))).toHaveLength(2);
    // Other words need no new reading.
    await db.savedSearch.update({ where: { id }, data: { excludeWords: ["PHP"] } });
    expect(await titles("INBOX")).toEqual(["Intern", "Needs it", "Optional", "Weak"]);
    expect(await titles("LEFT_OUT")).toEqual([]);
  });

  it("stay when another search wants them", async () => {
    const [first, second] = [await newSearch(["Java"]), await newSearch([])];
    await savePosting("DOU", raw("a", "Both", java), first.id);
    await savePosting("DOU", raw("a", "Both", java), second.id);
    expect([await titles("INBOX"), await titles("LEFT_OUT"), await titles("INBOX", first.id), await titles("LEFT_OUT", first.id)]).toEqual([["Both"], [], [], ["Both"]]);
  });

  it("aren't hidden once decided on by hand", async () => {
    const { id } = await newSearch(["Java"]);
    for (const title of ["Kept", "Saved", "Applied", "Manual", "Back"]) await savePosting("DOU", raw(title, title, java), id);
    expect(await titles("INBOX")).toEqual([]);
    await keepAnyway(await idOf("Kept"), true);
    await setStatus(await idOf("Saved"), "SAVED");
    await db.application.create({ data: { postingId: await idOf("Applied") } });
    await db.postingSource.create({ data: { postingId: await idOf("Manual"), source: "MANUAL", externalId: "m", url: "" } });
    await setStatus(await idOf("Back"), "DISMISSED");
    await setStatus(await idOf("Back"), "INBOX");
    expect(await titles("INBOX")).toEqual(["Applied", "Back", "Kept", "Manual"]);
    expect([await titles("SAVED"), await titles("SAVED", id), await titles("LEFT_OUT")]).toEqual([["Saved"], ["Saved"], []]);
    await keepAnyway(await idOf("Kept"), false);
    expect(await titles("LEFT_OUT")).toEqual(["Kept"]);
  });

  it("are read again when the full text comes, and when the profile's languages change", async () => {
    const { id } = await newSearch(["Java"]);
    await savePosting("DOU", raw("a", "Part", "", { complete: false }), id);
    expect(await titles("INBOX")).toEqual(["Part"]);
    await savePosting("DOU", raw("a", "Part", "- Strong experience with Java, Kotlin, Python or Node.js"), id);
    expect(await titles("INBOX")).toEqual(["Part"]);
    expect(await fillMentions()).toBe(0);
    await saveProfile(profileSchema.parse({ ...EMPTY_PROFILE, skillGroups: [{ name: "", skills: ["Rust"] }] }));
    expect(await titles("LEFT_OUT")).toEqual(["Part"]);
    // Ones saved before mentions were kept, more than a batch of them.
    await db.postingMention.deleteMany();
    await db.posting.updateMany({ data: { mentionsKey: "" } });
    await savePosting("DOU", raw("b", "Other", java), id);
    expect([await fillMentions(1), await fillMentions()]).toEqual([1, 0]);
    expect(await titles("LEFT_OUT")).toEqual(["Other", "Part"]);
  });
});
