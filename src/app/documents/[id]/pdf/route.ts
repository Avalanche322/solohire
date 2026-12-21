import { loadPage } from "@/documents/load";
import { PdfError, printPdf } from "@/documents/pdf";
import { emptyJobs } from "@/domain/document";

export async function GET(request: Request, { params }: RouteContext<"/documents/[id]/pdf">) {
  const page = await loadPage((await params).id, new URL(request.url).searchParams.get("version"));
  if (!page) return new Response("Not found", { status: 404 });
  const empty = page.content.kind === "RESUME" ? emptyJobs(page.content.content) : [];
  if (empty.length > 0) return new Response(`Every job needs at least one point. Add one to ${empty.join(" and ")}, then download the resume again.`, { status: 409 });
  try {
    const pdf = await printPdf(page.html);
    const name = page.file;
    return new Response(new Uint8Array(pdf), {
      headers: { "content-type": "application/pdf", "cache-control": "no-store", "content-disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` },
    });
  } catch (error) {
    if (error instanceof PdfError) return new Response(error.message, { status: 503 });
    throw error;
  }
}
