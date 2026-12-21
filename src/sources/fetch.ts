import { parseRobots, robotsAllow } from "./robots";
import { SourceError } from "./types";

// Polite requests to the job sites: one at a time per host with a gap, only to
// the hosts a source names, within robots.txt, and never again after a refusal
// until the next run.

const USER_AGENT = "Mozilla/5.0 (compatible; SoloHire/0.1; personal job search)";
const GAP_MS = 1_500;
const TIMEOUT_MS = 45_000;
const MAX_BYTES = 12 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const DAY_MS = 86_400_000;

type State = {
  turns: Map<string, Promise<void>>;
  robots: Map<string, { at: number; rules: ReturnType<typeof parseRobots> }>;
  kept: Map<string, { at: number; text: string }>;
};
const store = globalThis as unknown as { jobdeskFetch?: State };
const state = (store.jobdeskFetch ??= { turns: new Map(), robots: new Map(), kept: new Map() });

export type FetchOptions = {
  hosts: readonly string[];
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Share one answer this long, e.g. a feed several searches read. */
  keepMs?: number;
  /** An API we have a key for has its own terms instead of robots.txt. */
  robots?: boolean;
  /** Sent as JSON in a POST request, which is never redirected. */
  post?: unknown;
  timeoutMs?: number;
};

/** Waits for this host's turn, then leaves a gap before the next one. */
async function takeTurn(host: string, signal?: AbortSignal): Promise<void> {
  const before = state.turns.get(host) ?? Promise.resolve();
  const turn = before.then(() => undefined);
  state.turns.set(host, turn.then(() => new Promise((resolve) => setTimeout(resolve, GAP_MS))));
  await turn;
  signal?.throwIfAborted();
}

async function readText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new SourceError("The site's answer was too big to read.");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

async function request(start: string, options: FetchOptions): Promise<{ status: number; text: string }> {
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (url.protocol !== "https:" || !options.hosts.includes(url.hostname)) throw new SourceError(`The site sent us to another address (${url.hostname}).`);
    await takeTurn(url.hostname, options.signal);
    const timeout = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "user-agent": USER_AGENT, ...(options.post !== undefined && { "content-type": "application/json" }), ...options.headers },
        ...(options.post !== undefined && { method: "POST", body: JSON.stringify(options.post) }),
        redirect: "manual",
        cache: "no-store",
        signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
      });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        if (options.post !== undefined) throw new SourceError(`${url.hostname} sent the request to another address.`);
        url = new URL(location, url);
        continue;
      }
      return { status: response.status, text: await readText(response) };
    } catch (error) {
      if (error instanceof SourceError) throw error;
      options.signal?.throwIfAborted();
      throw new SourceError(timeout.aborted ? `${url.hostname} took too long to answer.` : `${url.hostname} couldn't be reached.`);
    }
  }
  throw new SourceError("The site redirected too many times.");
}

async function allowed(url: URL, options: FetchOptions): Promise<boolean> {
  let known = state.robots.get(url.origin);
  if (!known || Date.now() - known.at > DAY_MS) {
    const answer = await request(`${url.origin}/robots.txt`, { hosts: options.hosts, signal: options.signal });
    // Missing means no rules; a refusal or an error means "not now".
    if (answer.status >= 500 || [401, 403, 429].includes(answer.status)) throw new SourceError(`${url.hostname} refused the request (${answer.status}).`, true);
    known = { at: Date.now(), rules: answer.status === 200 ? parseRobots(answer.text) : [] };
    state.robots.set(url.origin, known);
  }
  return robotsAllow(known.rules, url.pathname + url.search);
}

/** The message an API puts in its error answer, kept short; "" when there's none. */
export function reasonIn(text: string): string {
  try {
    const data = JSON.parse(text) as { message?: unknown; error?: unknown };
    const error = data.error as { message?: unknown; title?: unknown } | string | undefined;
    const message = typeof error === "string" ? error : typeof error?.message === "string" ? error.message : typeof error?.title === "string" ? error.title : typeof data.message === "string" ? data.message : "";
    return message.replace(/\s+/g, " ").trim().replace(/\.$/, "").slice(0, 200);
  } catch {
    return "";
  }
}

export async function getText(address: string, options: FetchOptions): Promise<string> {
  const kept = state.kept.get(address);
  if (options.keepMs && kept && Date.now() - kept.at < options.keepMs) return kept.text;
  const url = new URL(address);
  if (options.robots !== false && !(await allowed(url, options))) throw new SourceError(`${url.hostname} asks programs not to read this page.`, true);
  const { status, text } = await request(address, options);
  // An API says why in its answer, such as a key that isn't subscribed to it.
  const why = options.robots === false ? reasonIn(text) : "";
  if (status === 401 || status === 403) throw new SourceError(`${url.hostname} refused the request (${status})${why ? `: ${why}` : ""}.`, true);
  if (status === 402) throw new SourceError(`${url.hostname} says the plan's quota is used up${why ? `: ${why}` : ""}. It works again when the quota renews.`, true);
  if (status === 429) throw new SourceError(`${url.hostname} says there were too many requests${why ? `: ${why}` : ""}.`, true);
  if (status !== 200 && !(status === 201 && options.post !== undefined)) throw new SourceError(`${url.hostname} answered with an error (${status})${why ? `: ${why}` : ""}.`);
  if (options.keepMs) {
    for (const [key, entry] of state.kept) if (Date.now() - entry.at > DAY_MS / 24) state.kept.delete(key);
    state.kept.set(address, { at: Date.now(), text });
  }
  return text;
}
