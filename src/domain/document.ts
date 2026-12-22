import { z } from "zod";

import { techOnce, withTech, type ProfileData } from "./profile";

// What a resume and a letter are made of. Jobs, dates, schools and contact details are
// copied from the profile by this code; a model only writes the texts around them. Job
// titles start as the profile's and change only when the user edits or asks for it. Dates
// and languages change only by hand.

const text = (max: number) => z.string().trim().max(max);
const bullets = z.array(text(1000)).max(15);
const tech = text(300).default("").transform(techOnce);

/** Older resumes have one flat list of skills: it becomes a group without a name. */
const skillGroups = z.preprocess(
  (value) => (Array.isArray(value) && value.every((entry) => typeof entry === "string") ? (value.length > 0 ? [{ name: "", skills: value }] : []) : value),
  z.array(z.object({ name: text(300), skills: z.array(text(80)).max(80) })).max(15),
);

const contactSchema = z.object({ name: text(300), email: text(300), phone: text(300), location: text(300), links: z.array(z.object({ label: text(300), url: text(300) })).max(20) });

export const resumeSchema = z.object({
  contact: contactSchema,
  headline: text(300),
  summary: text(3000),
  experience: z.array(z.object({ role: text(300), company: text(300), location: text(300), start: text(300), end: text(300), tech, bullets })).max(40),
  projects: z.array(z.preprocess(withTech, z.object({ name: text(300), url: text(300), tech, bullets }))).max(40),
  education: z.array(z.object({ degree: text(300), school: text(300), start: text(300), end: text(300), notes: text(300) })).max(20),
  certifications: z.array(z.object({ name: text(300), issuer: text(300), date: text(300), url: text(300).default("") })).max(40),
  skills: skillGroups,
  languages: z.array(z.object({ name: text(300), level: text(300) })).max(20),
});
export type Resume = z.output<typeof resumeSchema>;

export const letterSchema = z.object({ contact: contactSchema, date: text(60), greeting: text(300), body: text(8000), closing: text(300) });
export type Letter = z.output<typeof letterSchema>;

// What the model answers with.

const points = z.array(z.object({
  from: z.array(z.number().int()).describe("Numbers of the facts this point is written from"),
  text: z.string(),
})).max(6);
export const resumeDraftSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  experience: z.array(z.object({ job: z.number().int(), points })).max(40),
  projects: z.array(z.object({ project: z.number().int(), points })).max(6),
  skills: z.array(z.number().int()).max(30).describe("Numbers of the skills worth listing, the most relevant first"),
});
export type ResumeDraft = z.output<typeof resumeDraftSchema>;

export const letterDraftSchema = z.object({ paragraphs: z.array(z.string()).min(2).max(5) });

// What the model answers with when asked to change a document: null leaves a part as it is.

const reply = z.string().describe("To a request for a change: one to three short sentences on what you changed, or why you didn't. To a question: the full answer");
export const resumeChangesSchema = z.object({
  reply,
  headline: z.string().nullable(),
  summary: z.string().nullable(),
  experience: resumeDraftSchema.shape.experience.nullable().describe("Only the jobs whose points change, each with all its points"),
  roles: z.array(z.object({ job: z.number().int(), role: z.string() })).max(40).nullable().describe("Only the jobs whose title changes, each with its new title"),
  projects: resumeDraftSchema.shape.projects.nullable().describe("All the projects the resume should show"),
  skills: resumeDraftSchema.shape.skills.nullable().describe("Numbers of all the skills the resume should show, the most relevant first"),
});
export type ResumeChanges = z.output<typeof resumeChangesSchema>;
export const letterChangesSchema = z.object({ reply, paragraphs: z.array(z.string()).min(1).max(8).nullable().describe("The whole body of the letter") });
export type LetterChanges = z.output<typeof letterChangesSchema>;

/** The profile as numbered facts. Contact details stay out: a model doesn't need them. */
export function numberedProfile(profile: ProfileData): string {
  let fact = 0;
  const facts = (entries: string[]) => entries.map((entry) => `   [${++fact}] ${entry}`);
  const named = (parts: string[]) => parts.filter(Boolean).join(", ");
  return [
    `Headline: ${profile.headline}`, `Summary: ${profile.summary}`, `Location: ${profile.location}`,
    "Jobs:", ...profile.experience.flatMap((job, index) => [`${index + 1}. ${named([job.role, job.company, `${job.start} – ${job.end}`])}${job.tech ? ` (tech: ${job.tech})` : ""}`, ...facts(job.bullets)]),
    "Projects:", ...profile.projects.flatMap((project, index) => [`${index + 1}. ${project.name}${project.tech ? ` (tech: ${project.tech})` : ""}`, ...facts(project.bullets)]),
    "Skills:", ...numberedSkills(profile).map(({ number, skill, group }) => `${number}. ${skill}${group ? ` (${group})` : ""}`),
    "Education:", ...profile.education.map((entry) => `- ${named([entry.degree, entry.school, entry.start, entry.end, entry.notes])}`),
    "Certifications:", ...profile.certifications.map((entry) => `- ${named([entry.name, entry.issuer, entry.date])}`),
    "Languages:", ...profile.languages.map((entry) => `- ${named([entry.name, entry.level])}`),
  ].join("\n");
}

/** Every skill once, numbered across the groups, with the group it's in. */
function numberedSkills(profile: ProfileData): { number: number; skill: string; group: string; at: number }[] {
  const seen = new Set<string>();
  const all: { number: number; skill: string; group: string; at: number }[] = [];
  profile.skillGroups.forEach((group, at) => {
    for (const skill of group.skills) if (!seen.has(skill)) { seen.add(skill); all.push({ number: all.length + 1, skill, group: group.name, at }); }
  });
  return all;
}

const contactOf = ({ name, email, phone, location, links }: ProfileData) => ({ name, email, phone, location, links });

/**
 * Puts a draft together with the profile. Every job stays, in the profile's order, so no gap
 * appears; a point that isn't written from that job's own facts is dropped. A job left without
 * points gets its first fact as the profile words it, as no job may stand empty.
 */
export function assembleResume(profile: ProfileData, draft: ResumeDraft): Resume {
  const resume = draftResume(profile, draft);
  return { ...resume, experience: resume.experience.map((job, index) => (job.bullets.length > 0 ? job : { ...job, bullets: profile.experience[index].bullets.filter((fact) => fact.trim()).slice(0, 1) })) };
}

/** "English: C1" a line; a line without a colon is a language without a level. */
export const languagesText = (languages: Resume["languages"]): string => languages.map((entry) => [entry.name, entry.level].filter(Boolean).join(": ")).join("\n");
export function languagesOf(text: string): Resume["languages"] {
  return text.split("\n").map((line) => {
    const colon = line.indexOf(":");
    return colon >= 0 ? { name: line.slice(0, colon).trim(), level: line.slice(colon + 1).trim() } : { name: line.trim(), level: "" };
  }).filter((entry) => entry.name || entry.level);
}

/** The resume's jobs that have no points, by name. A resume with any can't be saved by hand or downloaded. */
export const emptyJobs = (resume: Resume): string[] =>
  resume.experience.filter((job) => !job.bullets.some((point) => point.trim())).map((job) => job.company || job.role || "a job without a name");

function draftResume(profile: ProfileData, draft: ResumeDraft): Resume {
  let fact = 0;
  const write = (own: string[], drafted: { from: number[]; text: string }[] | undefined) => {
    const first = fact + 1;
    fact += own.length;
    const last = fact;
    const kept = (drafted ?? []).filter((point) => point.text.trim() && point.from.length > 0 && point.from.every((number) => number >= first && number <= last));
    return kept.map((point) => point.text.trim());
  };
  const experience = profile.experience.map((job, index) => ({ ...job, bullets: write(job.bullets, draft.experience.find((entry) => entry.job === index + 1)?.points) }));
  const projects = profile.projects.map((project, index) => {
    const chosen = draft.projects.find((entry) => entry.project === index + 1);
    return { chosen: Boolean(chosen), entry: { ...project, bullets: write(project.bullets, chosen?.points) } };
  });
  // The chosen skills in the profile's groups, the most relevant first in each; a group with none chosen goes.
  const numbered = numberedSkills(profile);
  const rank = new Map([...new Set(draft.skills)].map((number, place) => [number, place]));
  const chosen = numbered.filter((entry) => rank.has(entry.number));
  const skills = profile.skillGroups.map((group, at) => ({
    name: group.name,
    skills: (chosen.length > 0 ? chosen : numbered).filter((entry) => entry.at === at).sort((a, b) => (rank.get(a.number) ?? 0) - (rank.get(b.number) ?? 0)).map((entry) => entry.skill),
  })).filter((group) => group.skills.length > 0);
  return resumeSchema.parse({
    contact: contactOf(profile), headline: draft.headline, summary: draft.summary, experience,
    projects: projects.filter((project) => project.chosen).map((project) => project.entry),
    education: profile.education, certifications: profile.certifications, languages: profile.languages,
    skills,
  });
}

export function assembleLetter(profile: ProfileData, paragraphs: string[], today: Date): Letter {
  return letterSchema.parse({
    contact: contactOf(profile),
    date: today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    greeting: "Hello, hope you're doing well!",
    body: paragraphs.map((paragraph) => paragraph.trim()).filter(Boolean).join("\n\n"),
    closing: "Best regards,",
  });
}

/** Which of the profile's jobs each job of a resume is (-1: none any more), also when its title or dates were changed. */
export function jobNumbers(profile: ProfileData, jobs: Resume["experience"]): number[] {
  const free = new Set(profile.experience.keys());
  const take = (fits: (entry: ProfileData["experience"][number]) => boolean) => {
    const at = [...free].find((index) => fits(profile.experience[index])) ?? -1;
    free.delete(at);
    return at;
  };
  type Entry = { role: string; company: string; start: string; end: string };
  // The surest signs first, for all the jobs, before a weaker one may take a job that's another's.
  const signs: ((entry: Entry, job: Entry) => boolean)[] = [
    (entry, job) => entry.role === job.role && entry.start === job.start, (entry, job) => entry.role === job.role && entry.end === job.end,
    (entry, job) => entry.start === job.start, (entry, job) => entry.role === job.role, (entry, job) => entry.end === job.end, () => true,
  ];
  const found = jobs.map(() => -1);
  for (const sign of signs) jobs.forEach((job, at) => { if (found[at] < 0) found[at] = take((entry) => entry.company === job.company && sign(entry, job)); });
  return found;
}

/**
 * Puts asked-for changes into a resume. Parts that aren't mentioned stay word for word, edits by hand
 * included. New points are held to the same rule as in a first draft; `dropped` counts those that failed it.
 */
export function changeResume(profile: ProfileData, current: Resume, changes: ResumeChanges): { resume: Resume; dropped: number } {
  const drafted = draftResume(profile, { headline: "", summary: "", experience: changes.experience ?? [], projects: changes.projects ?? [], skills: changes.skills ?? [] });
  let dropped = 0;
  const numbers = jobNumbers(profile, current.experience);
  const experience = current.experience.map((entry, at) => {
    const index = numbers[at];
    const role = index < 0 ? "" : changes.roles?.find((change) => change.job === index + 1)?.role.trim();
    const job = role ? { ...entry, role } : entry;
    const asked = index < 0 ? undefined : changes.experience?.find((entry) => entry.job === index + 1);
    if (!asked) return job;
    const bullets = drafted.experience[index].bullets;
    dropped += asked.points.length - bullets.length;
    // Nothing usable came back, or the job was to be emptied: better the old points than none.
    return bullets.length === 0 ? job : { ...job, bullets };
  });
  if (changes.projects) dropped += changes.projects.reduce((sum, entry) => sum + entry.points.length, 0) - drafted.projects.reduce((sum, entry) => sum + entry.bullets.length, 0);
  const resume = resumeSchema.parse({
    ...current, experience, headline: changes.headline ?? current.headline, summary: changes.summary ?? current.summary,
    projects: changes.projects ? drafted.projects : current.projects, skills: changes.skills?.length ? drafted.skills : current.skills,
  });
  return { resume, dropped };
}

export const changeLetter = (current: Letter, changes: LetterChanges): Letter =>
  changes.paragraphs ? letterSchema.parse({ ...current, body: changes.paragraphs.map((paragraph) => paragraph.trim()).filter(Boolean).join("\n\n") }) : current;

/** The texts a model or the user wrote, each with the place it's in and, for a job's points, the facts of that job. */
export function resumeTexts(resume: Resume, profile: ProfileData): WrittenText[] {
  const own = (entry: object | undefined) => (entry ? Object.values(entry).flat().join("\n") : undefined);
  const jobs = jobNumbers(profile, resume.experience).map((index) => profile.experience[index] as ProfileData["experience"][number] | undefined);
  const dates = (job: { start: string; end: string }) => [job.start, job.end].filter(Boolean).join(" – ");
  return [
    { where: "Headline", text: resume.headline },
    { where: "Summary", text: resume.summary },
    ...resume.experience.flatMap((job, at) => [
      ...(jobs[at] && jobs[at].role !== job.role ? [{ where: `the job title at ${job.company || jobs[at].role}`, text: job.role }] : []),
      ...(jobs[at] && dates(jobs[at]) !== dates(job) ? [{ where: `the dates at ${job.company || job.role}`, text: dates(job) }] : []),
      ...job.bullets.map((text) => ({ where: job.company || job.role, text, own: own(jobs[at]) })),
    ]),
    ...resume.projects.flatMap((project) => project.bullets.map((text) => ({ where: project.name, text, own: own(profile.projects.find((entry) => entry.name === project.name)) }))),
    ...resume.skills.flatMap((group) => group.skills.map((text) => ({ where: "Skills", text }))),
    // A language as the profile has it isn't written; one changed by hand is.
    ...languagesText(resume.languages).split("\n").filter((line) => line && !languagesText(profile.languages).split("\n").includes(line)).map((text) => ({ where: "Languages", text })),
  ];
}
export type WrittenText = { where: string; text: string; own?: string };

/** The letter as it goes into a form's text field: without the contacts and the date, which a form asks for itself. */
export const letterPlain = (letter: Letter): string =>
  [letter.greeting, letter.body, [letter.closing, letter.contact.name].filter(Boolean).join("\n")].filter(Boolean).join("\n\n");

export const letterTexts = (letter: Letter): WrittenText[] => letter.body.split(/\n{2,}/).map((text, index) => ({ where: `Paragraph ${index + 1}`, text }));
