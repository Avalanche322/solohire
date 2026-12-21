"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { startImport } from "../actions";

export function UploadForm() {
  const [state, action, pending] = useActionState(startImport, null);
  return (
    <form action={action} className="space-y-3">
      <Input type="file" name="file" accept="application/pdf" required aria-label="Resume as a PDF" />
      {state && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button disabled={pending}>{pending ? "Reading…" : "Import"}</Button>
    </form>
  );
}
