import type { Metadata } from "next";

import { loadSettings } from "@/ai/settings";
import { Button } from "@/components/ui/button";

import { SettingsForm } from "./form";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Claude works through your own subscription and uses up its limits. Haiku is the fastest and lightest on them, Opus the most careful.</p>
      </div>
      <SettingsForm settings={await loadSettings()} />
      <p className="border-t border-border pt-5 text-sm text-muted-foreground">Scoring and writing send Anthropic the posting and your profile without your name, email, phone and links. Importing a resume sends its whole text.</p>
      <section className="border-t border-border pt-5 text-sm">
        <h2 className="font-medium">Your data</h2>
        <p className="mt-1 text-muted-foreground">One JSON file with your profile, searches, postings, documents and applications. The Claude token and the keys of Apify and TheirStack aren’t in it.</p>
        <Button asChild variant="outline" className="mt-3"><a href="/export">Export everything</a></Button>
      </section>
    </div>
  );
}
