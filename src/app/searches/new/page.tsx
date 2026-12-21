import type { Metadata } from "next";

import { lockedSources } from "@/sources/ready";

import { SearchForm } from "../form";

export const metadata: Metadata = { title: "New search" };
export const dynamic = "force-dynamic";

export default function NewSearchPage() {
  return <div className="max-w-2xl space-y-5"><h1 className="text-xl font-semibold">New search</h1><SearchForm locked={lockedSources()} /></div>;
}
