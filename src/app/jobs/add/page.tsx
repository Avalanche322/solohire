import type { Metadata } from "next";

import { AddForm } from "./form";

export const metadata: Metadata = { title: "Add a posting" };

export default function AddPage() {
  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Add a posting</h1>
        <p className="mt-1 text-sm text-muted-foreground">A link is enough for most sites. For LinkedIn and Indeed, paste the text too, because it doesn’t let programs read its pages.</p>
      </div>
      <AddForm />
    </div>
  );
}
