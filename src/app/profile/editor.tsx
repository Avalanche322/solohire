"use client";

import { useEffect, useState, useTransition } from "react";

import { cn } from "cn";

import { LEVEL_LABELS, LEVELS, WORK_MODE_LABELS, WORK_MODES, type ProfileData } from "@/domain/profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";

import { saveProfile } from "./actions";
import { SkillGroups, SkillTags } from "./skills";

type Entry = Record<string, string | string[]>;
type Column = { name: string; label: string; wide?: boolean };
type ListKey = "links" | "experience" | "projects" | "education" | "certifications" | "languages" | "references";

const CONTACT = [["name", "Name"], ["headline", "Headline"], ["email", "Email"], ["phone", "Phone"], ["location", "Location"]] as const;

const LISTS: { key: ListKey; title: string; add: string; columns: Column[]; bullets?: boolean }[] = [
  { key: "links", title: "Links", add: "Add link", columns: [{ name: "label", label: "Label" }, { name: "url", label: "Address" }] },
  { key: "experience", title: "Work experience", add: "Add role", bullets: true, columns: [{ name: "role", label: "Role" }, { name: "company", label: "Company" }, { name: "location", label: "Location", wide: true }, { name: "start", label: "From" }, { name: "end", label: "To" }, { name: "tech", label: "Tech, as the resume lists it", wide: true }] },
  { key: "projects", title: "Projects", add: "Add project", bullets: true, columns: [{ name: "name", label: "Name" }, { name: "url", label: "Link" }, { name: "tech", label: "Tech, as the resume lists it", wide: true }] },
  { key: "education", title: "Degrees and courses", add: "Add education", columns: [{ name: "degree", label: "Degree" }, { name: "school", label: "School" }, { name: "start", label: "From" }, { name: "end", label: "To" }, { name: "notes", label: "Notes", wide: true }] },
  { key: "certifications", title: "Certifications", add: "Add certification", columns: [{ name: "name", label: "Name" }, { name: "issuer", label: "Issued by" }, { name: "date", label: "Date" }, { name: "url", label: "Link" }] },
  { key: "languages", title: "Languages", add: "Add language", columns: [{ name: "name", label: "Language" }, { name: "level", label: "Level" }] },
  { key: "references", title: "References", add: "Add reference", columns: [{ name: "name", label: "Name" }, { name: "role", label: "Their role" }, { name: "company", label: "Company" }, { name: "contact", label: "Email or phone" }] },
];

/** The groups the side navigation jumps between. */
const GROUPS = [
  { id: "basics", title: "Basics" },
  { id: "wishes", title: "Job wishes" },
  { id: "skills", title: "Skills and languages" },
  { id: "experience", title: "Experience" },
  { id: "education", title: "Education" },
  { id: "references", title: "References" },
] as const;

export function ProfileEditor({ initial }: { initial: ProfileData }) {
  const [data, setData] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [saving, start] = useTransition();

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (part: Partial<ProfileData>) => {
    setData((current) => ({ ...current, ...part }));
    setDirty(true);
    setMessage(null);
  };

  const save = () =>
    start(async () => {
      const clean = (entry: Entry) => ("bullets" in entry ? { ...entry, bullets: (entry.bullets as string[]).map((line) => line.trim()).filter(Boolean) } : entry);
      const filled = (entry: Entry) => Object.values(entry).some((value) => value.length > 0);
      const lists = Object.fromEntries(LISTS.map(({ key }) => [key, (data[key] as Entry[]).map(clean).filter(filled)]));
      // `skills` comes from the groups, so it isn't sent back.
      const next = { ...data, ...lists, skills: undefined } as unknown as ProfileData;
      const { error } = await saveProfile(next);
      if (error) return setMessage({ text: error, bad: true });
      setDirty(false);
      setMessage({ text: "Saved" });
    });

  const list = (key: ListKey) => {
    const { title, add, columns, bullets } = LISTS.find((entry) => entry.key === key)!;
    const entries = data[key] as Entry[];
    const put = (next: Entry[]) => change({ [key]: next } as Partial<ProfileData>);
    const edit = (index: number, name: string, value: string | string[]) => put(entries.map((entry, at) => (at === index ? { ...entry, [name]: value } : entry)));
    const move = (index: number) => put(entries.map((entry, at) => (at === index - 1 ? entries[index] : at === index ? entries[index - 1] : entry)));
    return (
      <Section title={title}>
        {entries.map((entry, index) => (
          <Card key={index} className="gap-3 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {columns.map((column) => <div key={column.name} className={column.wide ? "sm:col-span-2" : ""}><Text label={column.label} value={entry[column.name] as string} onChange={(value) => edit(index, column.name, value)} /></div>)}
            </div>
            {bullets && (
              <label className="block space-y-1 text-sm">
                <span className="font-medium">What you did, one point a line</span>
                <Textarea className="min-h-28" value={(entry.bullets as string[]).join("\n")} onChange={(event) => edit(index, "bullets", event.target.value.split("\n"))} />
              </label>
            )}
            <div className="flex gap-4 text-sm">
              {index > 0 && <Button type="button" variant="link" className="h-auto p-0" onClick={() => move(index)}>Move up</Button>}
              <Button type="button" variant="link" className="h-auto p-0 text-destructive" onClick={() => put(entries.filter((_, at) => at !== index))}>Remove</Button>
            </div>
          </Card>
        ))}
        <Button variant="outline" type="button" onClick={() => put([...entries, { ...Object.fromEntries(columns.map((column) => [column.name, ""])), ...(bullets ? { bullets: [] } : {}) }])}>{add}</Button>
      </Section>
    );
  };

  return (
    <div className="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10">
      <ProfileNav />
      <form className="min-w-0 space-y-12" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <Group id="basics">
          <Section title="Contact details">
            <div className="grid gap-4 sm:grid-cols-2">{CONTACT.map(([name, label]) => <Text key={name} label={label} value={data[name]} onChange={(value) => change({ [name]: value })} />)}</div>
          </Section>
          <Section title="Summary"><Textarea aria-label="Summary" className="min-h-28" value={data.summary} onChange={(event) => change({ summary: event.target.value })} /></Section>
          {list("links")}
        </Group>
        <Group id="wishes" hint="Scores weigh a job’s level and place against these. Leave a part empty and it isn’t counted.">
          <Section title="Levels you want"><Choices label="Levels you want" all={LEVELS} labels={LEVEL_LABELS} chosen={data.wishes.levels} onChange={(levels) => change({ wishes: { ...data.wishes, levels } })} /></Section>
          <Section title="Ways of working you accept"><Choices label="Ways of working you accept" all={WORK_MODES} labels={WORK_MODE_LABELS} chosen={data.wishes.modes} onChange={(modes) => change({ wishes: { ...data.wishes, modes } })} /></Section>
          <Section title="Places you can work in">
            <SkillTags
              id="places"
              skills={data.wishes.places}
              onChange={(places) => change({ wishes: { ...data.wishes, places } })}
              words={{ one: "place", list: "Your places", placeholder: "Kyiv, Poland, EU", hint: "Cities or countries for office or hybrid work, and where a remote employer may be. Press Enter or type a comma to add." }}
            />
          </Section>
        </Group>
        <Group id="skills">
          <Section title="Skills"><SkillGroups groups={data.skillGroups} onChange={(skillGroups) => change({ skillGroups })} /></Section>
          {list("languages")}
        </Group>
        <Group id="experience">
          {list("experience")}
          {list("projects")}
        </Group>
        <Group id="education">
          {list("education")}
          {list("certifications")}
        </Group>
        <Group id="references" hint="Only for you: references aren’t sent to Claude and don’t appear on resumes.">
          {list("references")}
        </Group>
        <div className="sticky bottom-0 border-t bg-background py-3">
          <div className="flex items-center gap-4">
            <Button disabled={saving}>{saving ? "Saving…" : "Save profile"}</Button>
            <span role="status" className={`text-sm ${message?.bad ? "text-destructive" : "text-muted-foreground"}`}>{message?.text ?? (dirty ? "Not saved yet" : "")}</span>
          </div>
        </div>
      </form>
    </div>
  );
}

/** Jumps between the groups and marks the one being read. */
function ProfileNav() {
  const [current, setCurrent] = useState<string>(GROUPS[0].id);
  useEffect(() => {
    // The group whose top has passed a third of the screen. The last group is tall enough to reach it.
    const pick = () => {
      const passed = GROUPS.filter((group) => (document.getElementById(group.id)?.getBoundingClientRect().top ?? Infinity) <= innerHeight / 3);
      setCurrent((passed.at(-1) ?? GROUPS[0]).id);
    };
    pick();
    addEventListener("scroll", pick, { passive: true });
    addEventListener("resize", pick);
    return () => {
      removeEventListener("scroll", pick);
      removeEventListener("resize", pick);
    };
  }, []);
  return (
    <nav aria-label="Profile sections" className="sticky top-0 z-10 -mx-4 mb-8 border-b bg-background px-4 py-2 sm:-mx-6 sm:px-6 lg:top-6 lg:mx-0 lg:mb-0 lg:self-start lg:border-0 lg:bg-transparent lg:p-0">
      <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {GROUPS.map((group) => (
          <li key={group.id} className="shrink-0">
            <a
              href={`#${group.id}`}
              aria-current={current === group.id ? "location" : undefined}
              // On narrow screens the list scrolls sideways; keep the current group in it.
              ref={(link) => { if (link && current === group.id) link.scrollIntoView({ block: "nearest", inline: "nearest" }); }}
              onClick={() => setCurrent(group.id)}
              className={cn("block rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground", current === group.id && "bg-accent font-medium text-foreground")}
            >
              {group.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const Group = ({ id, hint, children }: { id: (typeof GROUPS)[number]["id"]; hint?: string; children: React.ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-16 space-y-6 lg:scroll-mt-6", id === GROUPS[GROUPS.length - 1].id && "min-h-[70vh]")}>
    <div className="border-b pb-2">
      <h2 id={`${id}-title`} className="text-lg font-semibold">{GROUPS.find((group) => group.id === id)!.title}</h2>
      {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
    </div>
    {children}
  </section>
);

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="space-y-3"><h3 className="font-medium">{title}</h3>{children}</div>;

const Text = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
  <label className="block space-y-1 text-sm"><span className="font-medium">{label}</span><Input value={value} onChange={(event) => onChange(event.target.value)} /></label>
);

function Choices<T extends string>({ label, all, labels, chosen, onChange }: { label: string; all: readonly T[]; labels: Record<T, string>; chosen: T[]; onChange: (next: T[]) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-x-6 gap-y-2">
      {all.map((value) => (
        <label key={value} className="flex items-center gap-2 text-sm">
          <Checkbox checked={chosen.includes(value)} onCheckedChange={(on) => onChange(all.filter((entry) => (entry === value ? on === true : chosen.includes(entry))))} />
          {labels[value]}
        </label>
      ))}
    </div>
  );
}
