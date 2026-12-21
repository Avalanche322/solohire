import type { Metadata } from "next";
import Link from "next/link";

import { loadProfile } from "@/domain/load-profile";
import { Button } from "@/components/ui/button";

import { ProfileEditor } from "./editor";

export const metadata: Metadata = { title: "Profile" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="text-xl font-semibold">Profile</h1><p className="mt-1 text-sm text-muted-foreground">Scores, resumes and letters will use only what’s written here. Write it in English.</p></div>
        <Button asChild variant="outline" className="shrink-0"><Link href="/profile/import">Import from PDF</Link></Button>
      </div>
      <ProfileEditor initial={await loadProfile()} />
    </div>
  );
}
