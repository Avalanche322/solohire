import type { WrittenText } from "./document";
import type { ProfileData } from "./profile";

// Looks for numbers, names and technologies in a written text that the profile doesn't
// have. It can't judge a claim's meaning ("expert", "led"), so it points, never approves.

export type Doubt = { where: string; text: string; found: string[]; inPosting: boolean };

const ALIASES: Record<string, string> = { golang: "go", postgres: "postgresql", k8s: "kubernetes", js: "javascript", ts: "typescript", nodejs: "node.js", node: "node.js", reactjs: "react", "react.js": "react", gcp: "google" };
const NUMBER_WORDS = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const MONTHS: Record<string, string> = { jan: "january", feb: "february", mar: "march", apr: "april", jun: "june", jul: "july", aug: "august", sep: "september", sept: "september", oct: "october", nov: "november", dec: "december" };
/** Written with a capital in any text, so never a claim. */
const PLAIN = new Set(["i", "i'm", "i've", "i'd", "i'll", "english", "present"]);

type Word = { raw: string; key: string; start: boolean };

const keyOf = (raw: string) => {
  const lower = raw.toLowerCase();
  return ALIASES[lower] ?? MONTHS[lower] ?? lower;
};

/** Words and numbers; "Kafka-based" and "CI/CD" are two words each. */
function wordsIn(text: string): Word[] {
  const words: Word[] = [];
  let end = 0;
  for (const match of text.replace(/’/g, "'").matchAll(/[\p{L}\p{N}][\p{L}\p{N}+#.,'%]*/gu)) {
    const raw = match[0].replace(/[.,']+$/, "").replace(/'s$/, "");
    const before = text.slice(end, match.index);
    // Letters keep no commas ("Go,Java"), numbers do ("1,200").
    const parts = /^\d/.test(raw) ? [raw.replace(/,(?=\d{3}\b)/g, "")] : raw.split(",").filter(Boolean);
    parts.forEach((part, index) => words.push({ raw: part, key: keyOf(part), start: index === 0 && (words.length === 0 || /[.!?:\n•]/.test(before) || /[.!?]$/.test(match.input.slice(0, match.index).trimEnd())) }));
    end = match.index + match[0].length;
  }
  return words;
}

const numberOf = (key: string): string | null => {
  const word = NUMBER_WORDS.indexOf(key);
  if (word >= 0) return String(word + 2);
  // "40%", "12k", "3x" and "2nd" count by their digits; "C1" and "B2B" are names.
  return /^\d/.test(key) ? (key.match(/^\d+(?:[.,]\d+)?/)?.[0].replace(",", ".") ?? null) : null;
};

const isName = (word: Word) => /^\p{Lu}/u.test(word.raw) || /\p{Lu}|\d|[+#]/u.test(word.raw.slice(1));
/** A shape no ordinary word has: PostgreSQL, AWS, C1, C++. */
const isOdd = (word: Word) => /[\p{Lu}\d+#]/u.test(word.raw.slice(1));

const singular = (key: string) => (key.length > 3 ? key.replace(/s$/, "") : key);

function factsIn(text: string) {
  const words = wordsIn(text);
  return { keys: new Set(words.flatMap((word) => [word.key, singular(word.key)])), numbers: new Set(words.flatMap((word) => numberOf(word.key) ?? [])) };
}

/** Names the posting uses that a text could wrongly claim, also at the start of a sentence or without the capital. */
function postingTerms(posting: string): Set<string> {
  const words = wordsIn(posting);
  const ordinary = new Set(words.filter((word) => !isName(word)).map((word) => word.key));
  return new Set(words.filter((word) => word.raw.length > 2 && (isOdd(word) || (isName(word) && !word.start)) && numberOf(word.key) === null && !ordinary.has(word.key)).map((word) => word.key));
}

/** `allowed` is what may be named without being in the profile, such as the company a letter is for. */
export function checkFacts(texts: WrittenText[], profile: ProfileData, posting: string, allowed = ""): Doubt[] {
  const whole = factsIn(profileText(profile));
  const free = factsIn(allowed);
  const terms = postingTerms(posting);
  const inPosting = factsIn(posting);
  return texts.flatMap(({ where, text, own }) => {
    const numbers = own === undefined ? whole.numbers : factsIn(own).numbers;
    const found = new Map<string, string>();
    for (const word of wordsIn(text)) {
      const number = numberOf(word.key);
      if (number !== null) {
        if (!numbers.has(number) && !free.numbers.has(number)) found.set(number, word.raw);
        continue;
      }
      const suspect = isOdd(word) || (isName(word) && !word.start) || terms.has(word.key);
      const known = [word.key, singular(word.key)].some((key) => whole.keys.has(key) || free.keys.has(key) || PLAIN.has(key));
      if (suspect && !known) found.set(word.key, word.raw);
    }
    if (found.size === 0) return [];
    return [{ where, text, found: [...found.values()], inPosting: [...found.keys()].some((key) => inPosting.keys.has(key) || inPosting.numbers.has(key)) }];
  });
}

function profileText(profile: ProfileData): string {
  const strings = (value: unknown): string[] => (typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : []);
  return strings(profile).join("\n");
}
