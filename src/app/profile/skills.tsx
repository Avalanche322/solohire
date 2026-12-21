"use client";

import { XIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Splits typed or pasted text on commas and new lines. */
const split = (text: string) => text.split(/[,\n]/).map((skill) => skill.trim()).filter(Boolean);

type Words = { one: string; list: string; placeholder: string; hint: string };
const SKILLS: Words = { one: "skill", list: "Your skills", placeholder: "Go, PostgreSQL, Docker", hint: "Press Enter or type a comma to add. Pasting a list adds each one. The first ones count most on a resume." };

/** Tags: Enter or a comma adds what was typed, Backspace in an empty field takes the last one off. */
export function SkillTags({ skills, onChange, words = SKILLS, id = "skills" }: { skills: string[]; onChange: (skills: string[]) => void; words?: Words; id?: string }) {
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");

  const add = (text: string) => {
    const known = new Set(skills.map((skill) => skill.toLowerCase()));
    const fresh = split(text).filter((skill) => !known.has(skill.toLowerCase()) && known.add(skill.toLowerCase()));
    if (fresh.length > 0) onChange([...skills, ...fresh]);
    setNote(fresh.length > 0 ? `Added ${fresh.join(", ")}.` : text.trim() ? `Already in ${words.list.toLowerCase()}.` : "");
    setDraft("");
  };
  const remove = (skill: string) => {
    onChange(skills.filter((entry) => entry !== skill));
    setNote(`Removed ${skill}.`);
  };

  return (
    <div className="space-y-3">
      {skills.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={words.list}>
          {skills.map((skill) => (
            <li key={skill}>
              <Badge variant="secondary" className="gap-1 py-1 pr-1 pl-2.5 text-sm font-normal">
                {skill}
                <button type="button" className="rounded-sm p-0.5 text-muted-foreground hover:bg-background hover:text-foreground" aria-label={`Remove ${skill}`} onClick={() => remove(skill)}>
                  <XIcon className="size-3.5" aria-hidden />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <Input
        aria-label={`Add a ${words.one}`}
        aria-describedby={`${id}-hint`}
        placeholder={skills.length > 0 ? `Add a ${words.one}` : words.placeholder}
        value={draft}
        onChange={(event) => (/[,\n]/.test(event.target.value) ? add(event.target.value) : setDraft(event.target.value))}
        onBlur={() => draft.trim() && add(draft)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add(draft);
          } else if (event.key === "Backspace" && draft === "" && skills.length > 0) {
            remove(skills[skills.length - 1]);
          }
        }}
      />
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">{words.hint}</p>
      <p role="status" className="sr-only">{note}</p>
    </div>
  );
}

type Group = { name: string; skills: string[] };

/** Skills in named groups, as a resume lists them: "Backend", "Frontend". */
export function SkillGroups({ groups, onChange }: { groups: Group[]; onChange: (groups: Group[]) => void }) {
  const put = (index: number, part: Partial<Group>) => onChange(groups.map((group, at) => (at === index ? { ...group, ...part } : group)));
  return (
    <div className="space-y-4">
      {groups.map((group, index) => (
        <div key={index} className="space-y-2 rounded-lg border p-4">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Group</span>
            <Input value={group.name} placeholder="Backend" onChange={(event) => put(index, { name: event.target.value })} />
          </label>
          <SkillTags
            id={`skills-${index}`}
            skills={group.skills}
            onChange={(skills) => put(index, { skills })}
            words={{ one: group.name ? `${group.name} skill` : "skill", list: group.name ? `${group.name} skills` : "Skills in this group", placeholder: "Node.js, PostgreSQL, Redis", hint: "Press Enter or type a comma to add. Pasting a list adds each one. The first ones count most on a resume." }}
          />
          <div className="flex gap-4 text-sm">
            {index > 0 && <Button type="button" variant="link" className="h-auto p-0" onClick={() => onChange(groups.map((entry, at) => (at === index - 1 ? groups[index] : at === index ? groups[index - 1] : entry)))}>Move up</Button>}
            <Button type="button" variant="link" className="h-auto p-0 text-destructive" onClick={() => onChange(groups.filter((_, at) => at !== index))}>Remove group</Button>
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={() => onChange([...groups, { name: "", skills: [] }])}>Add a group</Button>
    </div>
  );
}
