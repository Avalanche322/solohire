// Whether a posting's title is one of the job titles a search asks for.
// Only the title counts: a posting that merely mentions "AI" in its text isn't an AI engineer's job.

/** Words that name the job itself; any of them stands for the others. */
const ROLE = new Set([
  "engineer", "engineers", "developer", "developers", "programmer", "dev", "devs",
  "розробник", "розробниця", "розробника", "розробники", "інженер", "інженерка", "програміст", "програмістка",
  "programista", "programistka", "inżynier",
]);
/** Levels and small words, left out of what a title asks for. */
const IGNORED = new Set(["senior", "middle", "mid", "junior", "strong", "regular", "sr", "jr", "principal", "staff", "ii", "iii", "a", "an", "the", "and", "of", "for", "with", "in", "і", "та"]);
const THE_ROLE = "§role";

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };

/** One spelling for the ways titles write the same thing. */
export function titleWords(title: string): string[] {
  const text = title
    .replace(/&(#\d+|[a-z]+);/gi, (whole, name: string) => (name.startsWith("#") ? String.fromCodePoint(Number(name.slice(1))) : ENTITIES[name.toLowerCase()] ?? whole))
    .toLowerCase()
    .replace(/front[\s-]*end/g, "frontend")
    .replace(/back[\s-]*end/g, "backend")
    .replace(/full[\s-]*stack/g, "fullstack")
    .replace(/(react|node|vue|next|nest|nuxt|express)\.?js\b/g, "$1")
    .replace(/\.net\b/g, " dotnet")
    .replace(/c\+\+/g, "cpp")
    .replace(/c#/g, "csharp");
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    // Cyrillic "АІ", as Ukrainian titles write AI.
    .map((word) => (word === "аі" ? "ai" : ROLE.has(word) ? THE_ROLE : word));
}

/** What a wanted title asks for: its words, without levels. Empty when it says nothing but a level. */
export function askedFor(title: string): string[] {
  return [...new Set(titleWords(title).filter((word) => !IGNORED.has(word)))];
}

/** A title fits when it has every word of one wanted title; "developer" and "engineer" count as one. No titles: everything fits. */
export function titleFits(title: string, wanted: readonly string[]): boolean {
  const asks = wanted.map(askedFor).filter((words) => words.length > 0);
  if (asks.length === 0) return true;
  const has = new Set(titleWords(title));
  return asks.some((words) => words.every((word) => has.has(word)));
}

/** A check for one search's titles, ready to call for every posting. */
export const fitsTitles = (wanted: readonly string[]) => (title: string) => titleFits(title, wanted);

/** A title's words as kept with a posting, for leaving out by word: "Java" is in "Java17 Developer" but not in "JavaScript Developer". */
export const keptWords = (title: string) => [...new Set(titleWords(title).flatMap((word) => [word, /^(\p{L}{3,})\d+$/u.exec(word)?.[1] ?? word]))];

/** The words a left-out entry needs all of; none when it has no letters or digits. */
export const leftOut = (entry: string) => [...new Set(titleWords(entry))];
