"use client";

import { useActionState } from "react";

import { MODELS, type Settings } from "@/ai/models";
import { Button } from "@/components/ui/button";
import { FormSelect } from "@/components/form-select";
import { hourText } from "@/sources/labels";

import { saveSettings, testModels, type SettingsState } from "./actions";

const TASKS = [
  ["reading", "Reading", "Finds what a posting asks for and sorts an imported resume into sections."],
  ["scoring", "Scoring", "Compares a posting’s requirements with your profile."],
  ["writing", "Writing", "Writes resumes and cover letters."],
] as const;

export function SettingsForm({ settings }: { settings: Settings }) {
  const [state, action, pending] = useActionState(
    (previous: SettingsState, form: FormData) => (form.get("intent") === "test" ? testModels(previous, form) : saveSettings(previous, form)),
    null,
  );
  return (
    <form action={action} className="space-y-5" onReset={(event) => event.preventDefault()}>
      {TASKS.map(([name, label, hint]) => (
        <label key={name} className="block space-y-1 text-sm">
          <span className="font-medium">{label}</span>
          <FormSelect className="w-60" name={name} label={`Model for ${label.toLowerCase()}`} defaultValue={settings[name]} options={Object.entries(MODELS).map(([id, title]) => [id, `Claude ${title}`] as const)} />
          <span className="block text-muted-foreground">{hint}</span>
        </label>
      ))}
      <fieldset className="space-y-3 border-t border-border pt-5 text-sm">
        <legend className="float-left mb-1 w-full font-medium">LinkedIn and Indeed</legend>
        <p className="clear-both text-muted-foreground">Every posting they send counts against the monthly quota of your Apify and TheirStack plans, so they are checked once a day. “Check now” counts too.</p>
        <div className="flex flex-wrap gap-6">
          <label className="space-y-1"><span className="block">Check each day at</span>
            <FormSelect className="w-28" name="linkedinHour" label="Hour to check LinkedIn and Indeed" defaultValue={String(settings.linkedinHour)} options={Array.from({ length: 24 }, (_, hour) => [String(hour), hourText(hour)] as const)} />
          </label>
        </div>
        <p className="text-muted-foreground">Each search says how many hours back to look. The Searches page shows what is left of both plans.</p>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button name="intent" value="save" disabled={pending}>Save</Button>
        <Button variant="outline" name="intent" value="test" disabled={pending}>Test connection</Button>
        <span role="status" className={`text-sm ${state && !state.ok ? "text-destructive" : "text-muted-foreground"}`}>{pending ? "Working…" : state?.text}</span>
      </div>
    </form>
  );
}
