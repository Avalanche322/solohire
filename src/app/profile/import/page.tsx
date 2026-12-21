import type { Metadata } from "next";
import Link from "next/link";

import { Refresher } from "@/components/live";
import { db } from "@/db/client";
import { profileSchema, SECTIONS, type ProfileData } from "@/domain/profile";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";

import { applyImport, discardImport } from "../actions";
import { UploadForm } from "./form";

export const metadata: Metadata = { title: "Import a resume" };
export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const job = await db.job.findFirst({ where: { type: "import-profile" }, orderBy: { createdAt: "desc" } });
  const working = job?.status === "QUEUED" || job?.status === "RUNNING";
  const result = job?.status === "DONE" ? profileSchema.parse(job.result) : null;
  return (
    <div className="max-w-3xl space-y-5">
      <Refresher active={working} />
      <div>
        <Link href="/profile" className="link text-sm">Back to profile</Link>
        <h1 className="mt-2 text-xl font-semibold">Import a resume</h1>
        {!result && <p className="mt-1 text-sm text-muted-foreground">The PDF’s text is sent to Claude, which sorts it into sections. You choose what to keep before anything in your profile changes.</p>}
      </div>
      {working && (
        <Card role="status" className="flex-row items-center justify-between gap-4 p-5 text-sm">
          {job?.notBefore ? `${job.error} The import goes on by itself after that.` : "Your resume is being read. This can take a few minutes."}
          {job?.status === "QUEUED" && <form action={discardImport}><Button variant="outline">Cancel</Button></form>}
        </Card>
      )}
      {job?.status === "FAILED" && <p role="alert" className="text-sm text-destructive">{job.error}</p>}
      {!working && !result && <UploadForm />}
      {job && result && (
        <form action={applyImport.bind(null, job.id)} className="space-y-4">
          <p className="text-sm text-muted-foreground">Check each section against your resume. The ones you tick replace the same section of your profile.</p>
          {SECTIONS.map((section) => {
            const lines = preview(result, section.keys);
            if (lines.length === 0) return null;
            return (
              <Card key={section.id} className="gap-0 p-4">
                <label className="flex items-center gap-2 font-medium"><Checkbox name="section" value={section.id} defaultChecked /> {section.label}</label>
                <div className="mt-2 pl-6 text-sm break-words whitespace-pre-line text-muted-foreground">{lines.join("\n")}</div>
              </Card>
            );
          })}
          <div className="flex gap-2"><Button>Use the ticked sections</Button><Button variant="outline" formAction={discardImport}>Discard</Button></div>
        </form>
      )}
    </div>
  );
}

function preview(data: ProfileData, keys: readonly (keyof ProfileData)[]): string[] {
  return keys.flatMap((key) => {
    const value = data[key];
    if (typeof value === "string") return value ? [value] : [];
    if (!Array.isArray(value)) return [];
    if (key === "skillGroups") return (value as { name: string; skills: string[] }[]).map((group) => `${group.name ? `${group.name}: ` : ""}${group.skills.join(", ")}`);
    return (value as Record<string, string | string[]>[]).flatMap((entry) => {
      const { bullets, ...rest } = entry;
      return [Object.values(rest).filter(Boolean).join(" · "), ...((bullets as string[] | undefined) ?? []).map((line) => `• ${line}`)];
    });
  });
}
