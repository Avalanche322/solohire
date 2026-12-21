"use client";

import { useActionState } from "react";

import { STATUS_LABELS, STATUSES } from "@/applications/status";
import type { ApplicationStatus } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormSelect } from "@/components/form-select";

import { moveWithDetails, saveReminder, type FormState } from "../actions";

const keep = (event: React.FormEvent) => event.preventDefault();
const Result = ({ state }: { state: FormState }) => <span role="status" className={`text-sm ${state && !state.ok ? "text-destructive" : "text-muted-foreground"}`}>{state?.text}</span>;

export function MoveForm({ id, status, today }: { id: string; status: ApplicationStatus; today: string }) {
  const [state, action, pending] = useActionState(moveWithDetails.bind(null, id), null);
  return (
    <form action={action} onReset={keep} className="flex flex-wrap items-end gap-3 text-sm">
      <label className="space-y-1"><span className="block">Move to</span>
        <FormSelect className="w-36" name="status" label="Move to" defaultValue={STATUSES[STATUSES.indexOf(status) + 1] ?? "DRAFT"} options={STATUSES.filter((value) => value !== status).map((value) => [value, STATUS_LABELS[value]] as const)} />
      </label>
      <label className="space-y-1"><span className="block">Day</span><Input type="date" name="on" max={today} defaultValue={today} required /></label>
      <label className="min-w-48 flex-1 space-y-1"><span className="block">Note</span><Input name="note" maxLength={1000} placeholder="Optional" /></label>
      <Button disabled={pending}>Move</Button>
      <Result state={state} />
    </form>
  );
}

export function ReminderForm({ id, day, text }: { id: string; day: string; text: string }) {
  const [state, action, pending] = useActionState(saveReminder.bind(null, id), null);
  return (
    <form action={action} onReset={keep} className="flex flex-wrap items-end gap-3 text-sm">
      <label className="space-y-1"><span className="block">Day</span><Input type="date" name="remindOn" defaultValue={day} required /></label>
      <label className="min-w-48 flex-1 space-y-1"><span className="block">What to do</span><Input name="remindText" maxLength={300} defaultValue={text} placeholder="Ask about the next step" /></label>
      <Button variant="outline" disabled={pending}>{day ? "Change reminder" : "Set reminder"}</Button>
      <Result state={state} />
    </form>
  );
}
