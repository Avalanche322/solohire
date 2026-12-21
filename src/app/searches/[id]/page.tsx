import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ConfirmButton } from "@/components/live";
import { db } from "@/db/client";
import { lockedSources } from "@/sources/ready";

import { deleteSearch } from "../actions";
import { SearchForm } from "../form";

export const metadata: Metadata = { title: "Edit search" };

export default async function EditSearchPage({ params }: PageProps<"/searches/[id]">) {
  const search = await db.savedSearch.findUnique({ where: { id: (await params).id } });
  if (!search) notFound();
  return (
    <div className="max-w-2xl space-y-8">
      <div className="space-y-5"><h1 className="text-xl font-semibold">{search.name}</h1><SearchForm search={search} locked={lockedSources()} /></div>
      <form action={deleteSearch.bind(null, search.id)} className="border-t border-border pt-5">
        <ConfirmButton destructive title={`Delete “${search.name}”?`} detail="The postings it found stay.">Delete search</ConfirmButton>
      </form>
    </div>
  );
}
