"use client";

import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="max-w-lg space-y-3">
      <h1 className="text-xl font-semibold">This page couldn’t load</h1>
      <p className="text-sm text-muted-foreground">The database may be stopped. Start it with <code>npm run db:up</code>, then try again.</p>
      <Button variant="outline" onClick={reset}>Try again</Button>
    </div>
  );
}
