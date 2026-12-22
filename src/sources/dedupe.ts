import { cityKeys, normal } from "./text";

// The same job on several sites, matched by plain code. A needless duplicate is
// better than a hidden job, so anything doubtful stays apart.

const LEGAL = new Set(["inc", "llc", "ltd", "limited", "corp", "gmbh", "ag", "se", "sa", "bv", "plc", "oy", "ab", "srl", "spolka", "tov"]);

export function companyKey(company: string): string {
  const words = normal(company.replace(/sp\.?\s*z\s*o\.?\s*o\.?/i, "")).split(" ").filter(Boolean);
  while (words.length > 1 && LEGAL.has(words.at(-1)!)) words.pop();
  return words.join(" ");
}

/** "Go Developer (m/f/d)" and "Go Developer" are one title; "Senior Go Developer" is another. */
export const titleKey = (title: string) => normal(title.replace(/\(\s*(?:[mfwdxhk]\s*\/\s*)+[mfwdxhk]\s*\)|\(\s*all genders\s*\)/gi, " "));

/** Whether two descriptions are one text, as when a company posts a job once per city. Different jobs under one title share far fewer words. */
export function sameText(a: string, b: string): boolean {
  return sameWords(wordsOf(a), wordsOf(b));
}

/** The different words of a description, for comparing one with many. */
export const wordsOf = (text: string) => new Set(normal(text).split(" "));

/** `least` is the share of all their different words that both have to have. */
export function sameWords(one: Set<string>, two: Set<string>, least = 0.95): boolean {
  if (one.size < 30 || two.size < 30) return false;
  // Sets this unlike in size can't share enough.
  if (Math.min(one.size, two.size) < least * Math.max(one.size, two.size)) return false;
  let shared = 0;
  for (const word of one) if (two.has(word)) shared++;
  return shared / (one.size + two.size - shared) >= least;
}

type Comparable = { company: string; title: string; cities: string[]; remote: boolean | null };

export function sameJob(a: Comparable, b: Comparable): boolean {
  const company = companyKey(a.company);
  if (!company || company !== companyKey(b.company) || titleKey(a.title) !== titleKey(b.title)) return false;
  const here = cityKeys(a.cities);
  const there = cityKeys(b.cities);
  if (here.length > 0 && there.length > 0) return here.some((city) => there.includes(city));
  // Without cities to compare, only two remote postings are the same.
  return a.remote === true && b.remote === true;
}
