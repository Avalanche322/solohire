import { describe, expect, it } from "vitest";

import { beforeCap, judgedFor, matchesSchema, checkQuotes, profileLines, requirementsSchema, scoreOf, summaryOf, wishLines, type CheckedRequirement, type Match } from "@/domain/fit";
import { profileSchema } from "@/domain/profile";
import { schemaForModel } from "@/ai/provider";

const need = (text: string, kind: "must" | "nice" = "must", confirmed = true): CheckedRequirement => ({ text, quote: text, kind, confirmed });
const match = (requirement: number, verdict: Match["verdict"], lines: number[] = [1]): Match => ({ requirement, verdict, lines, reason: "Because." });

describe("the score", () => {
  it("weighs must-haves three times and counts a partial match half", () => {
    const needs = [need("Go"), need("Kafka"), need("Docker", "nice")];
    expect(scoreOf(needs, [match(1, "yes"), match(2, "partial"), match(3, "no", [])], ["Skill: Go"]).score).toBe(Math.round((4.5 / 7) * 100));
    expect(scoreOf(needs, [match(3, "yes"), match(1, "yes"), match(2, "yes")], ["Skill: Go"]).score).toBe(100);
  });
  it("gives nothing for a match the profile doesn't show", () => {
    const { score, lines } = scoreOf([need("Go"), need("Rust")], [match(1, "yes"), match(2, "yes", [99])], ["Skill: Go"]);
    expect(score).toBe(50);
    expect(lines[0].evidence).toEqual(["Skill: Go"]);
    expect(lines[1]).toMatchObject({ verdict: "no", evidence: [], reason: expect.stringContaining("Nothing") });
  });
  it("leaves out what the posting doesn't say, and refuses to guess", () => {
    expect(scoreOf([need("Go"), need("Cobol", "must", false)], [match(1, "yes"), match(2, "no", [])], ["Skill: Go"]).score).toBe(100);
    expect(() => scoreOf([need("Go", "must", false)], [match(1, "yes")], ["x"])).toThrow(/requirements/);
    expect(() => scoreOf([need("Go"), need("Rust")], [match(1, "yes"), match(1, "yes")], ["x"])).toThrow(/skipped/);
  });
});

describe("the summary", () => {
  it("keeps only strengths the profile shows and gaps it doesn't fill", () => {
    const needs = [need("Go"), need("Kafka"), need("Rust"), need("Cobol", "must", false)];
    const { lines } = scoreOf(needs, [match(1, "yes"), match(2, "partial"), match(3, "yes", [99]), match(4, "no", [])], ["Skill: Go"]);
    const about = (...requirements: number[]) => requirements.map((requirement) => ({ requirement, text: ` ${needs[requirement - 1]?.text ?? "Nothing"} ` }));
    expect(summaryOf(lines, { role: " Payments. ", strengths: about(1, 2, 3, 9), gaps: about(1, 2, 3, 4) })).toEqual({ role: "Payments.", strengths: ["Go", "Kafka"], gaps: ["Kafka", "Rust"] });
  });
});

describe("level, place and caps", () => {
  const needs = [need("Go"), need("Kafka"), need("Rust"), need("Docker", "nice")];
  const judged = (level: "fits" | "below" | "far-above" | "unclear", place: "fits" | "stretch" | "cannot" | "unclear") => ({ level: { fit: level, reason: "Level." }, place: { fit: place, reason: "Place." } });

  it("count level and place beside the requirements", () => {
    const all = [match(1, "yes"), match(2, "yes"), match(3, "yes"), match(4, "yes")];
    expect(scoreOf(needs, all, ["Skill: Go"], judged("fits", "fits")).score).toBe(100);
    const { score, breakdown } = scoreOf(needs, all, ["Skill: Go"], judged("below", "stretch"));
    expect(score).toBe(85);
    expect(breakdown.parts.map((part) => [part.id, part.points, part.max])).toEqual([["requirements", 70, 70], ["level", 7.5, 15], ["place", 7.5, 15]]);
    // What can't be judged leaves the score to the rest.
    expect(scoreOf(needs, all, ["Skill: Go"], judged("unclear", "unclear")).breakdown.parts.map((part) => part.id)).toEqual(["requirements"]);
  });

  it("cap the score when a required point is missing, the level is far off or the place won't do", () => {
    const oneMissing = scoreOf(needs, [match(1, "yes"), match(2, "yes"), match(3, "no", []), match(4, "yes")], ["Skill: Go"]);
    expect(oneMissing.score).toBe(69);
    expect(oneMissing.breakdown.cap?.reason).toContain("“Rust” is required");
    // What the page shows the score was lowered from; also when level or place doesn't count.
    expect(beforeCap(oneMissing.breakdown)).toBeGreaterThan(oneMissing.score);
    const parts = [{ id: "requirements" as const, points: 60.6, max: 70, reason: "" }, { id: "level" as const, points: 15, max: 15, reason: "" }, { id: "place" as const, points: 15, max: 15, reason: "" }];
    expect([beforeCap({ parts }), beforeCap({ parts: parts.slice(0, 1) })]).toEqual([91, 87]);
    expect(scoreOf(needs, [match(1, "yes"), match(2, "no", []), match(3, "no", []), match(4, "yes")], ["Skill: Go"]).score).toBe(Math.min(49, Math.round((4 / 10) * 100)));
    expect(scoreOf(needs, [match(1, "yes"), match(2, "no", []), match(3, "no", []), match(4, "yes")], ["Skill: Go"]).breakdown.cap).toBeNull();
    const all = [match(1, "yes"), match(2, "yes"), match(3, "yes"), match(4, "yes")];
    expect(scoreOf(needs, all, ["Skill: Go"], judged("far-above", "fits")).score).toBe(69);
    expect(scoreOf(needs, all, ["Skill: Go"], judged("fits", "cannot")).score).toBe(49);
  });

  it("judge only what the profile has wishes for", () => {
    const answer = judged("fits", "cannot");
    const none = profileSchema.parse({});
    expect(wishLines(none)).toBeNull();
    expect(judgedFor(none, answer)).toEqual({ level: undefined, place: undefined });
    const some = profileSchema.parse({ wishes: { levels: ["SENIOR", "LEAD"], places: ["Kraków"] } });
    expect(wishLines(some)).toBe("Levels: Senior, Lead\nPlaces: Kraków");
    expect(judgedFor(some, answer)).toEqual(answer);
  });
});

describe("quotes", () => {
  const posting = "Вимоги:\n• Від 4 років досвіду з Go;\n• PostgreSQL, Kafka\nNice to have: C++";
  const confirmed = (quote: string) => checkQuotes([{ quote, text: "x", kind: "must" }], posting)[0].confirmed;
  it("have to be in the posting, whatever the punctuation", () => {
    expect([confirmed("від 4 років досвіду з Go"), confirmed("PostgreSQL Kafka"), confirmed("C++")]).toEqual([true, true, true]);
    expect([confirmed("Kubernetes"), confirmed("C#"), confirmed("—"), confirmed("5 years of experience with Go")]).toEqual([false, false, false, false]);
  });
});

describe("the profile a model sees", () => {
  it("is separate facts without contact details", () => {
    const lines = profileLines(profileSchema.parse({
      name: "Olena Testova", email: "olena@example.com", phone: "+48 1", links: [{ label: "GitHub", url: "github.com/olena" }],
      experience: [{ role: "Go Developer", company: "Example Pay", start: "2022", end: "Present", bullets: ["Built payments"] }], skills: ["Go"], languages: [{ name: "English", level: "C1" }],
    }));
    expect(lines).toEqual(["Go Developer at Example Pay, 2022 – Present", "Go Developer at Example Pay, 2022 – Present: Built payments", "Language: English, C1", "Skill: Go"]);
  });
});

describe("the form a model gets", () => {
  it("requires every field and the exact number of matches", () => {
    expect(schemaForModel(profileSchema).required).toContain("certifications");
    expect(JSON.stringify(schemaForModel(profileSchema))).not.toMatch(/maxLength|"default"/);
    expect(schemaForModel(matchesSchema(3))).toMatchObject({ properties: { matches: { minItems: 3, maxItems: 3 } } });
    expect(schemaForModel(requirementsSchema)).not.toHaveProperty("$schema");
  });
});
