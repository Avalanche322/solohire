import "server-only";

import { createHash } from "node:crypto";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

import { parse } from "node-html-parser";

import { fromJobPosting, jobPostingsIn } from "./jobposting";
import { htmlToText } from "./text";
import { SourceError, type RawPosting } from "./types";

// A posting the user adds by its link: the page is opened once, its JobPosting
// data read first and its main text otherwise. Addresses on this computer or the
// home network are refused, also after a redirect.

const MAX_BYTES = 3 * 1024 * 1024;
const PASTE = "Paste the posting's text instead.";

const closed = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) closed.addSubnet(net, bits, "ipv4");
// Only 2000::/3 is public IPv6; the rest, and IPv4 in disguise, is refused below.

export function isPublic(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return !closed.check(address, "ipv4");
  return version === 6 && /^[23][0-9a-f]{3}:/i.test(address) && !/^(?:2002|2001:0?db8|2001:0{0,4}):/i.test(address);
}

const publicLookup: LookupFunction = (host, options, callback) => {
  dnsLookup(host, { ...options, all: true }, (error, found) => {
    const addresses = found as LookupAddress[] | undefined;
    if (error || !addresses?.length) return callback(error ?? new Error("not found"), "", 0);
    if (!addresses.every((entry) => isPublic(entry.address))) return callback(Object.assign(new Error("private"), { code: "EPRIVATE" }), "", 0);
    if (options.all) return (callback as unknown as (error: null, all: LookupAddress[]) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

function open(url: URL): Promise<{ status: number; location?: string; type: string; body: string }> {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { lookup: publicLookup, timeout: 15_000, signal: AbortSignal.timeout(25_000), headers: { "user-agent": "Mozilla/5.0 (compatible; SoloHire/0.1; personal job search)", accept: "text/html" } }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BYTES) request.destroy(new Error("too big"));
        else chunks.push(chunk);
      });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, location: response.headers.location, type: response.headers["content-type"] ?? "", body: Buffer.concat(chunks).toString("utf8") }));
      response.on("error", reject);
    });
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
  });
}

export const manualId = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 32);

export async function readLink(link: string): Promise<RawPosting> {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new SourceError("That isn't a web address.");
  }
  for (let hop = 0; hop < 5; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (url.protocol !== "https:" || url.username || (isIP(host) && !isPublic(host))) throw new SourceError(`Only public https:// links can be opened. ${PASTE}`);
    const closed = /(^|\.)linkedin\.com$/i.test(host) ? "LinkedIn" : /(^|\.)indeed\.[a-z.]+$/i.test(host) ? "Indeed" : null;
    if (closed) throw new SourceError(`${closed} doesn't let programs read its pages. ${PASTE}`);
    let page;
    try {
      page = await open(url);
    } catch (error) {
      throw new SourceError((error as { code?: string }).code === "EPRIVATE" ? `Only public https:// links can be opened. ${PASTE}` : `The page couldn't be opened. ${PASTE}`);
    }
    if (page.status >= 300 && page.status < 400 && page.location) {
      url = new URL(page.location, url);
      continue;
    }
    if (page.status !== 200 || !/html/i.test(page.type)) throw new SourceError(`The site didn't show the posting (${page.status}). ${PASTE}`);
    const data = jobPostingsIn(page.body)[0];
    if (data) return fromJobPosting(data, manualId(link), link);
    const root = parse(page.body);
    root.querySelectorAll("nav, header, footer, aside, form").forEach((node) => node.remove());
    const description = htmlToText((root.querySelector("main") ?? root.querySelector("article") ?? root.querySelector("body") ?? root).innerHTML);
    if (description.length < 300) throw new SourceError(`There's no posting text on that page. ${PASTE}`);
    const title = root.querySelector("h1")?.text.trim() || root.querySelector("title")?.text.trim() || "Untitled posting";
    return { externalId: manualId(link), url: link, title, company: "", place: "", cities: [], remote: null, salary: null, description, complete: true, postedAt: null, expiresAt: null };
  }
  throw new SourceError(`The page redirected too many times. ${PASTE}`);
}
