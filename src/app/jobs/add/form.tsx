"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { addPosting } from "../actions";

export function AddForm() {
  const [state, action, pending] = useActionState(addPosting, null);
  const values = state?.values;
  return (
    <form action={action} className="space-y-4">
      <Field label="Link"><Input name="link" type="url" placeholder="https://" defaultValue={values?.link} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Job title"><Input name="title" defaultValue={values?.title} /></Field>
        <Field label="Company"><Input name="company" defaultValue={values?.company} /></Field>
        <Field label="Place"><Input name="place" placeholder="Warsaw, or Remote" defaultValue={values?.place} /></Field>
      </div>
      <Field label="Text of the posting"><Textarea className="min-h-64" name="text" defaultValue={values?.text} /></Field>
      {state && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button disabled={pending}>{pending ? "Adding…" : "Add posting"}</Button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1 text-sm"><span className="font-medium">{label}</span>{children}</label>;
}
