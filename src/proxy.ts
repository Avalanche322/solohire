import { NextResponse, type NextRequest } from "next/server";

// The app has no password because it only listens on this computer. Refusing other
// host names keeps a web page from reaching it by pointing its own domain here.
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  return host === "localhost" || host === "127.0.0.1" ? NextResponse.next() : new NextResponse("Not found", { status: 404 });
}
