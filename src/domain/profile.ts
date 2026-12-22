import { z } from "zod";

// The profile everything is written from. Dates stay as the user words them.

const short = z.string().trim().max(300).default("");

export const LEVELS = ["JUNIOR", "MIDDLE", "SENIOR", "LEAD"] as const;
export const WORK_MODES = ["remote", "hybrid", "office"] as const;
export const WORK_MODE_LABELS: Record<(typeof WORK_MODES)[number], string> = { remote: "Remote", hybrid: "Hybrid", office: "In an office" };
export const LEVEL_LABELS: Record<(typeof LEVELS)[number], string> = { JUNIOR: "Junior", MIDDLE: "Middle", SENIOR: "Senior", LEAD: "Lead" };
const bullets = z.array(z.string().trim().max(1000)).max(30).default([]);

const skill = z.string().trim().max(80);

/** "React, Redux, react" as "React, Redux": each technology once, as first written. A comma in brackets parts nothing. */
export function techOnce(text: string): string {
  const all = text.split(/,(?![^()]*\))/).map((name) => name.trim()).filter(Boolean);
  const once = all.filter((name, index) => all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === index);
  return once.length === all.length ? text : once.join(", ");
}

/** A project from before it had "tech" may list its technologies as a point, "Tech: …": they move to their own line. */
export function withTech(project: unknown): unknown {
  if (!project || typeof project !== "object" || !("bullets" in project) || !Array.isArray(project.bullets) || ("tech" in project && project.tech)) return project;
  const at = project.bullets.findIndex((point) => typeof point === "string" && point.length <= 300 && /^\s*tech(nologies)?\s*:/i.test(point));
  if (at < 0) return project;
  const tech = (project.bullets[at] as string).replace(/^[^:]*:\s*/, "").replace(/\.\s*$/, "");
  return { ...project, tech, bullets: project.bullets.filter((_, index) => index !== at) };
}

/** Profiles and imports from before skill groups have one flat list: it becomes a group without a name. */
function withGroups(input: unknown): unknown {
  if (!input || typeof input !== "object" || Array.isArray(input)) return input;
  const { skills, skillGroups, ...rest } = input as { skills?: unknown; skillGroups?: unknown; projects?: unknown };
  if (Array.isArray(rest.projects)) rest.projects = rest.projects.map(withTech);
  const grouped = Array.isArray(skillGroups) && skillGroups.length > 0;
  return { ...rest, skillGroups: grouped ? skillGroups : Array.isArray(skills) && skills.length > 0 ? [{ name: "", skills }] : [] };
}

/** The profile as it's stored and as an import fills it in: skills are in named groups, as on a resume. */
export const profileShape = z.object({
  name: short, headline: short, email: short, phone: short, location: short,
  links: z.array(z.object({ label: short, url: short })).max(20).default([]),
  summary: z.string().trim().max(3000).default(""),
  /** "company" may name a client too, as "Roku (GlobalLogic)". "tech" lists what the job used. */
  experience: z.array(z.object({ role: short, company: short, location: short, start: short, end: short, tech: short, bullets })).max(40).default([]),
  projects: z.array(z.object({ name: short, url: short, tech: short, bullets })).max(40).default([]),
  education: z.array(z.object({ degree: short, school: short, start: short, end: short, notes: short })).max(20).default([]),
  certifications: z.array(z.object({ name: short, issuer: short, date: short, url: short })).max(40).default([]),
  /** Skills by kind, such as "Backend" or "Frontend"; a group may have no name. */
  skillGroups: z.array(z.object({ name: short, skills: z.array(skill).max(80).default([]) })).max(15).default([]),
  languages: z.array(z.object({ name: short, level: short })).max(20).default([]),
  /** What the user looks for. Scoring weighs a job's level and place against it; it's never written on a resume. */
  wishes: z.object({
    levels: z.array(z.enum(LEVELS)).default([]),
    modes: z.array(z.enum(WORK_MODES)).default([]),
    places: z.array(z.string().trim().max(80)).max(30).default([]),
  }).default({ levels: [], modes: [], places: [] }),
  /** People who can vouch for you. Kept for you only: never sent to Claude and not printed on a resume. */
  references: z.array(z.object({ name: short, role: short, company: short, contact: short })).max(10).default([]),
});
/** Also gives `skills`, every skill once in the groups' order, for whatever doesn't need the groups. */
export const profileSchema = z.preprocess(withGroups, profileShape).transform((profile) => ({
  ...profile,
  experience: profile.experience.map((job) => ({ ...job, tech: techOnce(job.tech) })),
  projects: profile.projects.map((project) => ({ ...project, tech: techOnce(project.tech) })),
  skillGroups: profile.skillGroups.map((group) => ({ ...group, skills: [...new Set(group.skills.filter(Boolean))] })).filter((group) => group.skills.length > 0 || group.name),
  skills: [...new Set(profile.skillGroups.flatMap((group) => group.skills).filter(Boolean))],
}));
export type ProfileData = z.output<typeof profileSchema>;

export const EMPTY_PROFILE: ProfileData = profileSchema.parse({});

/** What the import offers one by one, for the user to accept or leave. */
export const SECTIONS = [
  { id: "contact", label: "Contact details", keys: ["name", "headline", "email", "phone", "location", "links"] },
  { id: "summary", label: "Summary", keys: ["summary"] },
  { id: "experience", label: "Experience", keys: ["experience"] },
  { id: "projects", label: "Projects", keys: ["projects"] },
  { id: "education", label: "Education", keys: ["education"] },
  { id: "certifications", label: "Certifications", keys: ["certifications"] },
  { id: "skills", label: "Skills", keys: ["skillGroups"] },
  { id: "languages", label: "Languages", keys: ["languages"] },
  { id: "references", label: "References", keys: ["references"] },
] as const satisfies readonly { id: string; label: string; keys: readonly (keyof ProfileData)[] }[];

const isEmpty = (value: unknown) => value === "" || (Array.isArray(value) && value.length === 0);

/** `current` with the chosen sections taken from `imported`; what the import left empty stays as it was. */
export function withSections(current: ProfileData, imported: ProfileData, chosen: readonly string[]): ProfileData {
  const next: Record<string, unknown> = { ...current };
  for (const section of SECTIONS) {
    if (!chosen.includes(section.id)) continue;
    for (const key of section.keys) if (!isEmpty(imported[key])) next[key] = imported[key];
  }
  return profileSchema.parse(next);
}
