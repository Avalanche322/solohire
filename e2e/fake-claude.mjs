// Loaded into the app before it starts: Claude's SDK is replaced with invented answers, and
// requests to anywhere but this computer fail. The app's own code runs unchanged.
import { registerHooks } from "node:module";

const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const { hostname } = new URL(input instanceof Request ? input.url : input);
  return ["localhost", "127.0.0.1"].includes(hostname) ? realFetch(input, init) : Promise.reject(new Error(`No network in these tests: ${hostname}`));
};

const between = (text, tag) => text.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`))?.[1] ?? "";
const numbered = (text) => text.split("\n").map((line) => line.replace(/^\d+\. /, ""));

/** What the posting's lines starting with a dash ask for. */
const requirements = (prompt) =>
  between(prompt, "posting").split("\n").filter((line) => line.startsWith("- ")).map((line) => ({ quote: line.slice(2), text: line.slice(2), kind: line.includes("a plus") ? "nice" : "must" }));

/** A requirement is met when a line of the profile has its first word. */
function match(prompt) {
  const profile = numbered(between(prompt, "profile"));
  const matches = numbered(between(prompt, "requirements")).map((text, index) => {
    const line = profile.findIndex((entry) => entry.includes(text.split(" ")[0])) + 1;
    return { requirement: index + 1, lines: line ? [line] : [], reason: line ? "Your profile shows it." : "Your profile doesn't show it.", verdict: line ? "yes" : "no" };
  });
  const about = (verdict, text) => matches.filter((entry) => entry.verdict === verdict).slice(0, 1).map(({ requirement }) => ({ requirement, text }));
  const fits = { fit: "fits", reason: "As you want it." };
  return { matches, level: fits, place: fits, summary: { role: "Building the invoices of a payments product.", strengths: about("yes", "You built a refunds dashboard."), gaps: about("no", "Your profile has no Kubernetes.") } };
}

const RESUME = { headline: "Full Stack Engineer", summary: "Builds payment products in React and Node.js.", experience: [{ job: 1, points: [{ from: [1], text: "Built the refunds dashboard in React" }] }, { job: 2, points: [{ from: [3], text: "Rebuilt the booking flow" }] }], projects: [], skills: [1, 2] };
const LETTER = { paragraphs: ["At Northwind Pay I built the refunds dashboard.", "I'd be glad to talk through how I could contribute to your team."] };

let failed = false;
/** In the chat, a question changes nothing, "break once" fails the first time, and anything else shortens the summary or the letter. */
function chat(prompt, isResume) {
  const last = between(prompt, "chat").split("Candidate: ").at(-1).trim();
  if (last === "break once" && (failed = !failed)) throw new Error("An invented failure");
  const same = isResume ? { headline: null, summary: null, experience: null, roles: null, projects: null, skills: null } : { paragraphs: null };
  if (last.endsWith("?")) return { ...same, reply: "Yes. At Northwind Pay I built the refunds dashboard." };
  return { ...same, reply: "It is shorter now.", ...(isResume ? { summary: "Builds payment products." } : { paragraphs: ["I built the refunds dashboard."] }) };
}

function answer(prompt, has) {
  if (has("reply")) return chat(prompt, has("headline"));
  if (has("requirements")) return { requirements: requirements(prompt) };
  if (has("matches")) return match(prompt);
  if (has("headline")) return RESUME;
  if (has("paragraphs")) return LETTER;
  if (has("titles")) return { titles: ["Fullstack Developer", "Web Developer"] };
  throw new Error("The invented Claude doesn't know this request. Add it to e2e/fake-claude.mjs.");
}

globalThis.fakeClaude = async function* ({ prompt, options }) {
  // Long enough to see that the app says it's working.
  await new Promise((done) => setTimeout(done, 200));
  const properties = options.outputFormat?.schema.properties;
  yield { type: "result", subtype: "success", is_error: false, result: "OK", structured_output: properties && answer(prompt, (name) => name in properties) };
};

// The built app asks for the package under a name with a hash after it.
const SDK = /^@anthropic-ai\/claude-agent-sdk(-[0-9a-f]+)?$/;
const url = `data:text/javascript,${encodeURIComponent("export const query = globalThis.fakeClaude;")}`;
registerHooks({ resolve: (name, context, next) => (SDK.test(name) ? { url, format: "module", shortCircuit: true } : next(name, context)) });
