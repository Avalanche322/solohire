import { notFound, redirect } from "next/navigation";

import { db } from "@/db/client";

/** Documents moved to their posting's apply page; old links go on there. */
export default async function DocumentPage({ params }: PageProps<"/documents/[id]">) {
  const document = await db.document.findUnique({ where: { id: (await params).id }, select: { postingId: true, kind: true } });
  if (!document) notFound();
  redirect(`/apply/${document.postingId}${document.kind === "LETTER" ? "?tab=letter" : ""}`);
}
