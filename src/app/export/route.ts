import { today } from "@/applications/status";
import { db } from "@/db/client";

/** Everything of the user's in one file. Background jobs are left out: they only repeat it. */
export async function GET() {
  const [profile, settings, searches, postings] = await Promise.all([
    db.profile.findUnique({ where: { id: 1 } }),
    db.settings.findUnique({ where: { id: 1 } }),
    db.savedSearch.findMany({ orderBy: { createdAt: "asc" } }),
    db.posting.findMany({
      orderBy: { createdAt: "asc" }, omit: { titleKey: true, companyKey: true, mentionsKey: true },
      include: { sources: true, searches: { select: { id: true } }, documents: { include: { versions: { orderBy: { createdAt: "asc" } }, messages: { orderBy: { createdAt: "asc" } } } }, application: { include: { events: { orderBy: { createdAt: "asc" } } } } },
    }),
  ]);
  const body = JSON.stringify({ app: "SoloHire", format: 1, exportedAt: new Date(), profile, settings, searches, postings }, null, 2);
  return new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-disposition": `attachment; filename="solohire-${today()}.json"` } });
}
