"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import type { SavedSearch } from "@/generated/prisma/browser";
import { LANGUAGE_CODES, LANGUAGES, type Language } from "@/sources/language";
import { BOARDS, BY_TECHNOLOGY, EXPERIENCE_LABELS, KEY_NAMES, names, PAID, SOURCE_LABELS, type Searchable } from "@/sources/labels";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

import { saveSearch } from "./actions";
import { Titles } from "./titles";

export function SearchForm({ search, locked }: { search?: SavedSearch; locked: Searchable[] }) {
  const [state, action, pending] = useActionState(saveSearch.bind(null, search?.id ?? null), null);
  const site = (source: Searchable) => (
    <li key={source} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="w-36"><Check name="sources" value={source} label={SOURCE_LABELS[source]} checked={search ? search.sources.includes(source) : !locked.includes(source)} /></span>
      {locked.includes(source) && <span className="text-muted-foreground">Needs a key: add {KEY_NAMES[source]} to .env.local and restart the app.</span>}
      {!PAID.includes(source) && (
        <NativeSelect size="sm" name={`askBy.${source}`} aria-label={`Ask ${SOURCE_LABELS[source]} for`} defaultValue={(search ? search.byTechnology : BY_TECHNOLOGY).includes(source) ? "technology" : "title"}>
          <NativeSelectOption value="title">Job titles</NativeSelectOption>
          <NativeSelectOption value="technology">Technologies</NativeSelectOption>
        </NativeSelect>
      )}
    </li>
  );
  return (
    <form action={action} className="space-y-5" ref={keepOnReset}>
      <Section id="all" title="All sites" detail="What to look for, and what Jobs shows from every site.">
        <Titles initial={search?.titles ?? []} />
        <Field label="Name" hint="Optional."><Input name="name" defaultValue={search?.name} /></Field>
        <Field label="Cities" hint="Optional, separated with commas. Remote postings and ones without a city are always shown."><Input name="cities" defaultValue={search?.cities.join(", ")} /></Field>
        <Check name="remoteOnly" value="on" label="Remote only" checked={search?.remoteOnly} />
        <Languages keep={search?.languages ?? []} leave={search ? search.excludeLanguages : ["pl"]} />
        <Field label="Leave out words" hint="Postings with any of these words in the title are hidden, e.g. intern, php. Only whole words count: java doesn’t hide JavaScript. For C#, .NET, Java, PHP, WordPress, C++, Go, Kotlin, Scala and Ruby the description counts too: the posting is hidden when the job needs them, but not when they’re optional or a choice that suits your profile. What’s hidden is under Left out in Jobs."><Input name="excludeWords" defaultValue={search?.excludeWords.join(", ")} /></Field>
        <Field label="Leave out companies" hint="Optional, separated with commas. Their postings are hidden."><Input name="excludeCompanies" defaultValue={search?.excludeCompanies.join(", ")} /></Field>
      </Section>
      <Section id="boards" title={names(BOARDS)} detail="Free, checked every 4 hours while the app runs.">
        <fieldset className="space-y-2 text-sm">
          <legend className="font-medium">Sites, and what each is asked for</legend>
          <ul className="space-y-2">{BOARDS.map(site)}</ul>
        </fieldset>
        <Field label="Technologies" hint="E.g. react, node.js. For the sites set to technologies above, each one on its own; with none, they are asked for the job titles. Postings still need one of the job titles.">
          <Input name="keywords" defaultValue={search?.keywords.join(", ")} />
        </Field>
        <fieldset className="space-y-2 text-sm">
          <legend className="font-medium">Experience</legend>
          <div className="flex flex-wrap gap-4">{Object.entries(EXPERIENCE_LABELS).map(([value, label]) => <Check key={value} name="experience" value={value} label={label} checked={search?.experience.some((level) => level === value)} />)}</div>
          <p className="text-muted-foreground">Leave empty for any. DOU and Djinni leave out postings that don’t state the level you pick.</p>
        </fieldset>
      </Section>
      <Section id="services" title={names(PAID)} detail={<>Asked for the job titles once a day, at the hour set in <Link className="link" href="/settings">Settings</Link>. Every posting they send counts against a monthly quota.</>}>
        <fieldset className="space-y-2 text-sm">
          <legend className="font-medium">Sites</legend>
          <ul className="space-y-2">{PAID.map(site)}</ul>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="LinkedIn: posted in the last … hours" hint="24 is a day. With less than 24 some postings are missed. Empty: everything since the last check, a week the first time.">
            <Input className="max-w-24" type="number" name="maxAgeHours" min={1} max={720} defaultValue={search ? search.maxAgeHours ?? "" : 24} />
          </Field>
          <Field label="Indeed: posted in the last … hours" hint="Indeed’s postings reach TheirStack a few days late, so 96, four days, finds what arrived since the last check. It goes by the day, not the hour.">
            <Input className="max-w-24" type="number" name="indeedMaxAgeHours" min={1} max={720} defaultValue={search ? search.indeedMaxAgeHours ?? "" : 96} />
          </Field>
        </div>
        <Field label="Country" hint="Two letters, e.g. pl, ua or de."><Input className="max-w-24" name="country" maxLength={2} defaultValue={search?.country ?? "pl"} /></Field>
      </Section>
      {state && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button disabled={pending}>{pending ? "Saving…" : search ? "Save search" : "Create search"}</Button>
    </form>
  );
}

/** A language can be kept or left out, not both: ticking it in one list unticks it in the other. */
function Languages(initial: { keep: string[]; leave: string[] }) {
  const [keep, setKeep] = useState(initial.keep);
  const [leave, setLeave] = useState(initial.leave);
  const choose = (code: Language, list: "keep" | "leave", on: boolean) => {
    const [set, other] = list === "keep" ? [setKeep, setLeave] : [setLeave, setKeep];
    set((current) => (on ? [...current, code] : current.filter((entry) => entry !== code)));
    if (on) other((current) => current.filter((entry) => entry !== code));
  };
  const boxes = (list: "keep" | "leave", name: string, chosen: string[]) => (
    <div className="flex flex-wrap gap-4">
      {LANGUAGE_CODES.map((code) => (
        <label key={code} className="flex items-center gap-2 text-sm">
          <Checkbox name={name} value={code} checked={chosen.includes(code)} onCheckedChange={(on) => choose(code, list, on === true)} /> {LANGUAGES[code]}
        </label>
      ))}
    </div>
  );
  return (
    <>
      <fieldset className="space-y-2 text-sm">
        <legend className="font-medium">Posting language must be</legend>
        {boxes("keep", "languages", keep)}
        <p className="text-muted-foreground">Leave all unticked for any language.</p>
      </fieldset>
      <fieldset className="space-y-2 text-sm">
        <legend className="font-medium">Leave out postings in</legend>
        {boxes("leave", "excludeLanguages", leave)}
        <p className="text-muted-foreground">The language is told from the posting’s text. Postings too short to tell are kept. A language ticked in one list is unticked in the other.</p>
      </fieldset>
    </>
  );
}

const Section = ({ id, title, detail, children }: { id: string; title: string; detail: React.ReactNode; children: React.ReactNode }) => (
  <Card className="block p-5 sm:p-6">
    <section aria-labelledby={`${id}-sites`} className="space-y-5">
      <div><h2 id={`${id}-sites`} className="font-semibold">{title}</h2><p className="mt-0.5 text-sm text-muted-foreground">{detail}</p></div>
      {children}
    </section>
  </Card>
);

const Field = ({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) => (
  <label className="block space-y-1 text-sm"><span className="block font-medium">{label}</span>{children}<span className="block text-muted-foreground">{hint}</span></label>
);

/**
 * React empties a form after its action, which would lose what was chosen when there's an error.
 * Stopped before the checkboxes hear of it, as they put themselves back otherwise.
 */
function keepOnReset(form: HTMLFormElement | null) {
  if (!form) return;
  const keep = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  form.addEventListener("reset", keep, { capture: true });
  return () => form.removeEventListener("reset", keep, { capture: true });
}

const Check = ({ name, value, label, checked }: { name: string; value: string; label: string; checked?: boolean }) => (
  <label className="flex items-center gap-2 text-sm"><Checkbox name={name} value={value} defaultChecked={checked} /> {label}</label>
);
