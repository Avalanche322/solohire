import { z } from "zod";

import { LEVEL_LABELS, WORK_MODE_LABELS, type ProfileData } from "./profile";

// How well the profile fits a posting. A model reads what the posting asks for and
// points at the profile lines that answer it; the number itself is worked out here,
// so it can be explained line by line and the same answers always give the same score.

export const WEIGHTS = { must: 3, nice: 1 } as const;
export const CREDIT = { yes: 1, partial: 0.5, no: 0 } as const;

/** What the score is made of, out of 100. A part that can't be judged is left out, and the rest count for it. */
export const PARTS = { requirements: { label: "Requirements", weight: 70 }, level: { label: "Level", weight: 15 }, place: { label: "Place", weight: 15 } } as const;
export type PartId = keyof typeof PARTS;
/** The most a score can be when something rules the job out. */
export const CAPS = { oneMustMissing: 69, mustsMissing: 49, levelFarOff: 69, cannotWorkThere: 49 } as const;

export const LEVEL_FITS = ["far-below", "below", "fits", "above", "far-above", "unclear"] as const;
export const PLACE_FITS = ["fits", "stretch", "cannot", "unclear"] as const;
const LEVEL_VALUE: Record<(typeof LEVEL_FITS)[number], number | null> = { "far-below": 0, below: 0.5, fits: 1, above: 0.5, "far-above": 0, unclear: null };
const PLACE_VALUE: Record<(typeof PLACE_FITS)[number], number | null> = { fits: 1, stretch: 0.5, cannot: 0, unclear: null };
export type Judged = { level?: { fit: (typeof LEVEL_FITS)[number]; reason: string }; place?: { fit: (typeof PLACE_FITS)[number]; reason: string } };

/** The short read above the score: what the job is, and what speaks for and against the candidate. */
export const summarySchema = z.object({ role: z.string(), strengths: z.array(z.string()), gaps: z.array(z.string()) });
export type Summary = z.output<typeof summarySchema>;

export const breakdownSchema = z.object({
  parts: z.array(z.object({ id: z.enum(["requirements", "level", "place"]), points: z.number(), max: z.number(), reason: z.string() })),
  cap: z.object({ at: z.number(), reason: z.string() }).nullable(),
  /** Missing in scores from before there was one. */
  summary: summarySchema.optional(),
});
export type Breakdown = z.output<typeof breakdownSchema>;

/** What the parts come to out of 100, before any cap. */
export function beforeCap({ parts }: Pick<Breakdown, "parts">): number {
  const sum = (key: "points" | "max") => parts.reduce((total, part) => total + part[key], 0);
  return Math.round((sum("points") / sum("max")) * 100);
}

export const requirementsSchema = z.object({
  requirements: z.array(z.object({
    quote: z.string().describe("The words of the posting this comes from, copied exactly, in the posting's language"),
    text: z.string().describe("The requirement in short, plain English"),
    kind: z.enum(["must", "nice"]),
  })).max(25),
});
export type Requirement = z.output<typeof requirementsSchema>["requirements"][number];
export type CheckedRequirement = Requirement & { confirmed: boolean };
export const checkedSchema = z.array(requirementsSchema.shape.requirements.element.extend({ confirmed: z.boolean() }));

const summaryPoint = z.object({ requirement: z.number().int().describe("The number of the requirement it is about"), text: z.string().describe("At most 20 words") });
const summaryDraftSchema = z.object({
  role: z.string().describe("One or two short sentences"),
  strengths: z.array(summaryPoint).max(3),
  gaps: z.array(summaryPoint).max(3),
});
export type SummaryDraft = z.output<typeof summaryDraftSchema>;

/** The answer's form for this many requirements, so none is left out. */
export const matchesSchema = (count: number) =>
  z.object({
    matches: z.array(z.object({
      requirement: z.number().int(),
      lines: z.array(z.number().int()).max(5).describe("Numbers of the profile lines that show it; empty when there are none"),
      reason: z.string().describe("One short sentence"),
      verdict: z.enum(["yes", "partial", "no"]),
    })).length(count),
    level: z.object({ fit: z.enum(LEVEL_FITS), reason: z.string().describe("One short sentence") }),
    place: z.object({ fit: z.enum(PLACE_FITS), reason: z.string().describe("One short sentence") }),
    // Last, so it is written from the verdicts above.
    summary: summaryDraftSchema,
  });
export type Match = z.output<ReturnType<typeof matchesSchema>>["matches"][number];

export const scoreLineSchema = z.object({
  text: z.string(), kind: z.enum(["must", "nice"]), confirmed: z.boolean(), verdict: z.enum(["yes", "partial", "no"]), reason: z.string(), evidence: z.array(z.string()),
});
export type ScoreLine = z.output<typeof scoreLineSchema>;

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? [];

/** Marks requirements whose quote isn't in the posting: the model may have made them up, so they don't count. */
export function checkQuotes(requirements: Requirement[], posting: string): CheckedRequirement[] {
  const all = words(posting);
  const whole = ` ${all.join(" ")} `;
  const known = new Set(all);
  return requirements.map((requirement) => {
    const quote = words(requirement.quote);
    // A quote may skip a few words or join two lines, so most of its words are enough.
    const confirmed = quote.length > 0 && (whole.includes(` ${quote.join(" ")} `) || (quote.length >= 4 && quote.filter((word) => known.has(word)).length / quote.length >= 0.8));
    return { ...requirement, confirmed };
  });
}

/** The profile as separate facts a model can point at. Name, email, phone and links aren't needed for this, so they stay out. */
export function profileLines(profile: ProfileData): string[] {
  const list = (...parts: string[]) => parts.filter(Boolean).join(", ");
  const dates = (start: string, end: string) => [start, end].filter(Boolean).join(" – ");
  const titled = (title: string, bullets: string[]) => [title, ...bullets.map((bullet) => (title ? `${title}: ${bullet}` : bullet))];
  return [
    profile.headline && `Headline: ${profile.headline}`,
    profile.location && `Location: ${profile.location}`,
    profile.summary && `Summary: ${profile.summary}`,
    ...profile.experience.flatMap((job) => titled(list([job.role, job.company].filter(Boolean).join(" at "), dates(job.start, job.end)), [...(job.tech ? [`Tech: ${job.tech}`] : []), ...job.bullets])),
    ...profile.projects.flatMap((project) => titled(project.name && `Project ${project.name}`, [...(project.tech ? [`Tech: ${project.tech}`] : []), ...project.bullets])),
    ...profile.education.map((school) => `Education: ${list(school.degree, school.school, dates(school.start, school.end), school.notes)}`),
    ...profile.certifications.map((entry) => `Certification: ${list(entry.name, entry.issuer, entry.date)}`),
    ...profile.languages.map((language) => `Language: ${list(language.name, language.level)}`),
    ...profile.skills.map((skill) => `Skill: ${skill}`),
  ].filter(Boolean);
}

export const canScore = (profile: ProfileData) => profile.experience.length > 0 || profile.skills.length > 0 || profile.projects.length > 0;

/** The candidate's wishes as the model reads them; null when there are none. */
export function wishLines(profile: ProfileData): string | null {
  const { levels, modes, places } = profile.wishes;
  const lines = [
    levels.length > 0 && `Levels: ${levels.map((level) => LEVEL_LABELS[level]).join(", ")}`,
    modes.length > 0 && `Ways of working: ${modes.map((mode) => WORK_MODE_LABELS[mode]).join(", ")}`,
    // Places may have commas of their own ("Wrocław, Poland"), so a semicolon parts them.
    places.length > 0 && `Places: ${places.join("; ")}`,
  ].filter(Boolean);
  return lines.length > 0 ? lines.join("\n") : null;
}

/** Only what the candidate gave wishes for is judged. */
export function judgedFor(profile: ProfileData, answer: { level?: Judged["level"]; place?: Judged["place"] }): Judged {
  const { levels, modes, places } = profile.wishes;
  return { level: levels.length > 0 ? answer.level : undefined, place: modes.length > 0 || places.length > 0 ? answer.place : undefined };
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Requirements make up most of the score: must-haves weigh three times as much as nice-to-haves,
 * and a partial match counts half. A match without a profile line to show for it counts as none.
 * The job's level and place count for the rest, when there are wishes to judge them by.
 * A missing must-have, a level far off or a place the candidate can't work in caps the score.
 */
export function scoreOf(requirements: CheckedRequirement[], matches: Match[], profile: string[], judged: Judged = {}): { score: number; lines: ScoreLine[]; breakdown: Breakdown } {
  const lines = requirements.map((requirement, index): ScoreLine => {
    const match = matches.find((entry) => entry.requirement === index + 1);
    if (!match) throw new Error("The model skipped a requirement. Try again.");
    const evidence = [...new Set(match.lines)].flatMap((line) => profile[line - 1] ?? []);
    const { text, kind, confirmed } = requirement;
    if (match.verdict !== "no" && evidence.length === 0) return { text, kind, confirmed, verdict: "no", reason: "Nothing in your profile shows this.", evidence };
    return { text, kind, confirmed, verdict: match.verdict, reason: match.reason.trim(), evidence: match.verdict === "no" ? [] : evidence };
  });
  const counted = lines.filter((line) => line.confirmed);
  const total = counted.reduce((sum, line) => sum + WEIGHTS[line.kind], 0);
  if (total === 0) throw new Error("This posting doesn't state requirements to compare with.");
  const earned = counted.reduce((sum, line) => sum + WEIGHTS[line.kind] * CREDIT[line.verdict], 0);

  const musts = counted.filter((line) => line.kind === "must");
  const missing = musts.filter((line) => line.verdict === "no");
  const shown = (kind: "must" | "nice") => {
    const of = counted.filter((line) => line.kind === kind);
    return of.length === 0 ? "" : `${of.filter((line) => line.verdict === "yes").length} of ${plural(of.length, kind === "must" ? "required point" : "nice-to-have", kind === "must" ? "required points" : "nice-to-haves")}${of.some((line) => line.verdict === "partial") ? ` (${of.filter((line) => line.verdict === "partial").length} partly)` : ""}`;
  };
  const values: Record<PartId, { value: number | null; reason: string }> = {
    requirements: { value: earned / total, reason: `You show ${[shown("must"), shown("nice")].filter(Boolean).join(" and ")}.` },
    level: { value: judged.level ? LEVEL_VALUE[judged.level.fit] : null, reason: judged.level?.reason.trim() ?? "" },
    place: { value: judged.place ? PLACE_VALUE[judged.place.fit] : null, reason: judged.place?.reason.trim() ?? "" },
  };
  let points = 0;
  let max = 0;
  const parts = (Object.keys(PARTS) as PartId[]).flatMap((id) => {
    const { value, reason } = values[id];
    if (value === null) return [];
    const weight = PARTS[id].weight;
    points += value * weight;
    max += weight;
    return [{ id, points: Math.round(value * weight * 10) / 10, max: weight, reason }];
  });
  const uncapped = Math.round((points / max) * 100);

  const caps: { at: number; reason: string }[] = [];
  if (missing.length === 1) caps.push({ at: CAPS.oneMustMissing, reason: `“${missing[0].text}” is required and your profile doesn’t show it.` });
  if (missing.length > 1) caps.push({ at: CAPS.mustsMissing, reason: `${plural(missing.length, "required point isn’t", "required points aren’t")} in your profile.` });
  if (judged.level?.fit === "far-above" || judged.level?.fit === "far-below") caps.push({ at: CAPS.levelFarOff, reason: `The role is far ${judged.level.fit === "far-above" ? "above" : "below"} the levels you want.` });
  if (judged.place?.fit === "cannot") caps.push({ at: CAPS.cannotWorkThere, reason: "The job is somewhere or works in a way you don’t accept." });
  const cap = caps.reduce<{ at: number; reason: string } | null>((lowest, entry) => (!lowest || entry.at < lowest.at ? entry : lowest), null);
  const score = cap ? Math.min(uncapped, cap.at) : uncapped;
  return { score, lines, breakdown: { parts, cap: cap && uncapped > cap.at ? cap : null } };
}

/** Keeps only what the scored lines bear out: a strength the profile shows, a gap it doesn't fill. */
export function summaryOf(lines: ScoreLine[], draft: SummaryDraft): Summary {
  const kept = (points: SummaryDraft["strengths"], against: ScoreLine["verdict"]) =>
    points.flatMap(({ requirement, text }) => {
      const line = lines[requirement - 1];
      return line?.confirmed && line.verdict !== against && text.trim() ? [text.trim()] : [];
    });
  return { role: draft.role.trim(), strengths: kept(draft.strengths, "no"), gaps: kept(draft.gaps, "yes") };
}
