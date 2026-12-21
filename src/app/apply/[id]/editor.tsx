"use client";

import { useEffect, useState, useTransition } from "react";

import { languagesOf, languagesText, type Letter, type Resume } from "@/domain/document";
import type { Content } from "@/documents/load";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { saveDocument } from "../../documents/actions";
import { unsaved } from "./unsaved";

/** What the profile says of a job on the resume; null when the profile no longer has it. */
export type InProfile = { role: string; start: string; end: string } | null;

/** Edits the texts, job titles, dates and languages. Employers and contact details come from the profile and are changed there. `jobs` are the resume's jobs as the profile has them, `languages` the profile's. */
export function DocumentEditor({ id, initial, busy, jobs, languages }: { id: string; initial: Content; busy: boolean; jobs: InProfile[]; languages: Resume["languages"] }) {
  const [content, setContent] = useState<Resume | Letter>(initial.content);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    unsaved.add(id);
    return () => {
      removeEventListener("beforeunload", warn);
      unsaved.delete(id);
    };
  }, [dirty, id]);

  const change = (part: Partial<Resume> | Partial<Letter>) => {
    setContent((current) => ({ ...current, ...part }) as Resume | Letter);
    setDirty(true);
    setError(null);
  };
  const save = () =>
    start(async () => {
      const result = await saveDocument(id, initial.kind === "RESUME" ? tidied(content as Resume) : content);
      setError(result.error);
      if (!result.error) setDirty(false);
    });

  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save(); }}>
      <fieldset disabled={busy || saving} className="space-y-4">
        {initial.kind === "RESUME" ? <ResumeFields resume={content as Resume} change={change} jobs={jobs} languages={languages} /> : <LetterFields letter={content as Letter} change={change} />}
        <div className="flex items-center gap-3">
          <Button disabled={!dirty}>{saving ? "Saving…" : "Save as a new version"}</Button>
          <span role="status" className={`text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}>{error ?? (dirty ? "Not saved yet. The preview and PDF show the saved version." : "")}</span>
        </div>
      </fieldset>
      {initial.kind === "RESUME" && <p className="text-sm text-muted-foreground">Job titles, dates and languages changed here stay in this resume only. Employers and contact details come from your profile: change them there, then write the resume again.</p>}
    </form>
  );
}

function tidied(resume: Resume): Resume {
  const lines = (bullets: string[]) => bullets.map((line) => line.trim()).filter(Boolean);
  const own = <T extends { bullets: string[] }>(entries: T[]) => entries.map((entry) => ({ ...entry, bullets: lines(entry.bullets) }));
  return { ...resume, experience: own(resume.experience), projects: own(resume.projects), skills: resume.skills.filter((group) => group.skills.length > 0), languages: resume.languages.filter((entry) => entry.name) };
}

/** "Backend: Node.js, NestJS" a line; a line without a colon is a group without a name. */
const groupsText = (groups: Resume["skills"]) => groups.map((group) => `${group.name ? `${group.name}: ` : ""}${group.skills.join(", ")}`).join("\n");
function groupsOf(text: string): Resume["skills"] {
  return text.split("\n").map((line) => {
    const colon = line.indexOf(":");
    const [name, list] = colon >= 0 ? [line.slice(0, colon).trim(), line.slice(colon + 1)] : ["", line];
    return { name, skills: list.split(",").map((skill) => skill.trim()).filter(Boolean) };
  }).filter((group) => group.name || group.skills.length > 0);
}

function ResumeFields({ resume, change, jobs, languages }: { resume: Resume; change: (part: Partial<Resume>) => void; jobs: InProfile[]; languages: Resume["languages"] }) {
  const inProfile = (index: number, key: "role" | "start" | "end") => {
    const own = jobs[index]?.[key];
    return own && own !== resume.experience[index][key] ? `In your profile: ${own}` : undefined;
  };
  const job = (index: number, part: Partial<Resume["experience"][number]>) => change({ experience: resume.experience.map((other, at) => (at === index ? { ...other, ...part } : other)) });
  return (
    <>
      <Field label="Headline"><Input value={resume.headline} onChange={(event) => change({ headline: event.target.value })} /></Field>
      <Field label="Summary"><Textarea className="min-h-24" value={resume.summary} onChange={(event) => change({ summary: event.target.value })} /></Field>
      {resume.experience.map((entry, index) => (
        <fieldset key={index} className="space-y-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">{[entry.company || "Job", [entry.start, entry.end].filter(Boolean).join(" – ")].filter(Boolean).join(", ")}</legend>
          <Field label="Job title" hint={inProfile(index, "role")}>
            <Input required={Boolean(jobs[index]?.role)} maxLength={300} value={entry.role} onChange={(event) => job(index, { role: event.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="From" hint={inProfile(index, "start")}><Input maxLength={300} value={entry.start} onChange={(event) => job(index, { start: event.target.value })} /></Field>
            <Field label="To" hint={inProfile(index, "end")}><Input maxLength={300} value={entry.end} onChange={(event) => job(index, { end: event.target.value })} /></Field>
          </div>
          <Field label="Points" hint="One point a line."><Textarea className="min-h-28" value={entry.bullets.join("\n")} onChange={(event) => job(index, { bullets: event.target.value.split("\n") })} /></Field>
        </fieldset>
      ))}
      {resume.projects.map((entry, index) => (
        <Field key={index} label={entry.name} hint="One point a line.">
          <Textarea className="min-h-28" value={entry.bullets.join("\n")} onChange={(event) => change({ projects: resume.projects.map((other, at) => (at === index ? { ...other, bullets: event.target.value.split("\n") } : other)) })} />
        </Field>
      ))}
      <SkillsField groups={resume.skills} change={change} />
      <LanguagesField languages={resume.languages} own={languages} change={change} />
    </>
  );
}

/** Edited as text, so a half-typed line isn't tidied away while typing. */
function SkillsField({ groups, change }: { groups: Resume["skills"]; change: (part: Partial<Resume>) => void }) {
  const [text, setText] = useState(() => groupsText(groups));
  return (
    <Field label="Skills" hint="A group a line, as “Backend: Node.js, PostgreSQL”. A line without a name and a colon is a group without a name.">
      <Textarea className="min-h-28" value={text} onChange={(event) => { setText(event.target.value); change({ skills: groupsOf(event.target.value) }); }} />
    </Field>
  );
}

/** Edited as text too; the profile's own languages are named when they differ. */
function LanguagesField({ languages, own, change }: { languages: Resume["languages"]; own: Resume["languages"]; change: (part: Partial<Resume>) => void }) {
  const [text, setText] = useState(() => languagesText(languages));
  const profile = languagesText(own);
  const differs = profile !== languagesText(languagesOf(text));
  return (
    <Field label="Languages" hint={`A language a line, as “English: C1”.${differs ? ` In your profile: ${profile ? profile.split("\n").join(", ") : "none"}.` : ""}`}>
      <Textarea className="min-h-20" value={text} onChange={(event) => { setText(event.target.value); change({ languages: languagesOf(event.target.value) }); }} />
    </Field>
  );
}

function LetterFields({ letter, change }: { letter: Letter; change: (part: Partial<Letter>) => void }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Greeting"><Input value={letter.greeting} onChange={(event) => change({ greeting: event.target.value })} /></Field>
        <Field label="Date"><Input value={letter.date} onChange={(event) => change({ date: event.target.value })} /></Field>
      </div>
      <Field label="Letter" hint="Leave an empty line between paragraphs."><Textarea className="min-h-96" value={letter.body} onChange={(event) => change({ body: event.target.value })} /></Field>
      <Field label="Sign-off"><Input value={letter.closing} onChange={(event) => change({ closing: event.target.value })} /></Field>
    </>
  );
}

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block space-y-1 text-sm"><span className="font-medium">{label}</span>{children}{hint && <span className="block text-muted-foreground">{hint}</span>}</label>
);
