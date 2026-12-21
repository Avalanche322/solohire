import { loadPage } from "@/documents/load";

export async function GET(request: Request, { params }: RouteContext<"/documents/[id]/preview">) {
  const page = await loadPage((await params).id, new URL(request.url).searchParams.get("version"));
  if (!page) return new Response("Not found", { status: 404 });
  return new Response(page.html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'" } });
}
