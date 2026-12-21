import { leftOut } from "./titles";

// How a posting's text mentions a technology that a search leaves out: whether the job needs it,
// or only names it. Worked out from the text alone, sentence by sentence, without a model.

/** Raised when the rules change, so that every posting is looked at again. */
const RULES = 1;

/** The technologies looked for in a posting's text. Other left-out words act on titles only. */
export const TECHNOLOGIES = {
  dotnet: { name: "C# / .NET", words: ["csharp", "dotnet"], re: /C#|(?<![\p{L}\p{N}@.-])(?:ASP)?\.NET\b/iu },
  java: { name: "Java", words: ["java"], re: /(?<![\p{L}\p{N}])Jav(?:a|y|ie|ą|ę)(?:\d+)?(?![\p{L}\p{N}])(?!\s?Script)/u },
  php: { name: "PHP", words: ["php"], re: /(?<![\p{L}\p{N}])PHP(?![\p{L}])/iu },
  wordpress: { name: "WordPress", words: ["wordpress"], re: /wordpress/iu },
  cpp: { name: "C++", words: ["cpp"], re: /C\+\+/iu },
  // "Go" is also a verb, so it counts only where a list or a sentence's end follows.
  go: { name: "Go", words: ["go", "golang"], re: /\bGolang\b|(?<![\p{L}\p{N}-])Go(?=\s*(?:[,/);•]|$|\.(?:\s|$)|(?:or|and|lub|oraz|i|або|та)\s))/u },
  kotlin: { name: "Kotlin", words: ["kotlin"], re: /\bKotlin/iu },
  scala: { name: "Scala", words: ["scala"], re: /(?<!\p{L})Scala(?!\p{L})/u },
  ruby: { name: "Ruby", words: ["ruby"], re: /\bRuby\b/iu },
} as const;
export type Technology = keyof typeof TECHNOLOGIES;
const ALL = Object.entries(TECHNOLOGIES) as [Technology, (typeof TECHNOLOGIES)[Technology]][];

/** The technology a left-out word stands for, if its mentions in the text are looked for. */
export const technologyOf = (word: string): Technology | undefined => {
  const words = leftOut(word);
  return words.length === 1 ? ALL.find(([, { words: names }]) => (names as readonly string[]).includes(words[0]))?.[0] : undefined;
};

/** What the profile can have that makes a choice of languages include the user. */
const SKILLS = {
  JavaScript: "javascript|\\bJS\\b", TypeScript: "typescript|\\bTS\\b", Python: "python", "Node.js": "\\bnode(?:\\.?js)?\\b", NestJS: "nest\\.?js", Express: "express\\.?js",
} as const;
const JS_FAMILY = /javascript|typescript|\bJS\b|\bTS\b|\bnode|nest\.?js|express\.?js|react/iu;
const OTHERS = [/(?<!\p{L})java(?!\s?script)\b/iu, /c#|\.net\b/iu, /c\+\+/iu, /\bgo\b|golang/iu, /kotlin/iu, /scala\b/iu, /ruby/iu, /\brust\b/iu, /php/iu, /\bswift\b/iu, /\bperl\b/iu];

export type Mine = { key: string; own: RegExp; title: RegExp; react: boolean };

/** The user's languages, from the profile's skills. `key` changes when a posting has to be looked at again. */
export function mineFrom(skills: readonly string[]): Mine {
  const found = Object.entries(SKILLS).filter(([name]) => skills.some((skill) => skill.toLowerCase().replace(/\.?js$/, "") === name.toLowerCase().replace(/\.?js$/, "")));
  const react = skills.some((skill) => /^react\b/i.test(skill));
  const none = "(?!)";
  return {
    key: [RULES, ...found.map(([name]) => name), ...(react ? ["React"] : [])].join(" "),
    own: new RegExp(found.map(([, re]) => re).join("|") || none, "iu"),
    title: new RegExp([...found.map(([, re]) => re), ...(react ? ["react", "next\\.?js"] : [])].join("|") || none, "iu"),
    react,
  };
}

const LANGUAGE = /javascript|typescript|python|node(?:\.?js)?\b|java\b|c#|\.net\b|c\+\+|\bgo\b|golang|kotlin|scala|ruby|rust|php|swift|react|angular|vue|sql/giu;
const NICE = /nice[\s-]to[\s-]have|\b(?:a|strong|big|huge) plus\b|\bplus(?:es)?\b(?=\s*[:.;)]?$)|advantage|\bbonus\b|preferred|preferabl|desirable|welcome|valuable|valued|optional|mile widzian|atutem|preferencyj|acceptable|highly relevant|\batut\b|preferowan|opcjonaln|плюсом|перевагою|бажано|буде перевага/iu;
const CHOICE = /\bor\b|\blub\b|\balbo\b|\bbądź\b|(?<!\p{L})(?:або|чи|или)(?!\p{L})|one of|at least one|any of|one or more|such as|e\.g\.|\bnp\.|jedn(?:ego|ej|ym) (?:lub|z)|similar|for example|одн(?:ієї|ією|а|у) з/iu;
/** A choice that takes in the whole sentence. */
const WIDE = /one of|at least one|any of|one or more|such as|e\.g\.|for example|\bnp\.|jednego z/iu;
const WEAK = /familiar|rozumieni/iu;
/** Said of the whole sentence, wherever the technology stands in it. */
const WEAK_ALL = /\bbasic|podstaw|базов|(?:ability|able) to (?:\w+ )?read|comfortable reading other|(?:здатність|вміння) читати/iu;
const EXPERIENCE = /experience|proficien|knowledge|expertise|strong|skills|doświadczeni|znajomoś|umiejętnoś|praktyk|досвід|знання|впевнен|володін/iu;
const HEADINGS = [
  ["nice", NICE],
  ["offer", /offer|benefit|oferujemy|пропонуємо|why (?:join|us|this)|perks|keywords|at a glance/iu],
  ["required", /requirement|qualif|must[\s-]?have|you(?:'ll|’ll| will)? (?:need|have|bring)|you bring|looking for|your profile|who you are|what we expect|\brequired\b|skills|wymagan|oczekuj|profil (?:stanow|kandydat)|вимоги|очікуємо|потрібн|need to succeed|about you|twój profil/iu],
  ["about", /about|o projekcie|o nas|про (?:нас|проєкт|компан)|the role|tech(?:nolog\w*)? stack|technolog/iu],
  ["duties", /responsib|you(?:'ll|’ll| will) (?:do|build|own)|obowiązk|zadania|będziesz|обов|займатис|завдання|duties/iu],
] as const;
const BULLET = /^\s*(?:[•*·●▪✅\-–—]|o(?=\s)|\d+[.)](?=\s))+\s*/u;
/** Shortenings whose full stop doesn't end a sentence. */
const SHORT = /\b(e\.g|i\.e|np|m\.in|min|tzn|itp|etc)\.\s/giu;
const OR = "(?:or|lub|albo|або|чи)";

const matches = (source: string, text: string) => new RegExp(source, "iu").test(text);
/** "Go or …" and "… or Go": an alternative to the technology itself, not to its version or a detail further on. */
const beside = (text: string, re: RegExp) => matches(`(?:${re.source})\\)?[^,.;]{0,8}(?<!\\p{L})${OR}\\s+(?!newer|higher|above|later|prior|nowsz|wyż|вище)|(?<!\\p{L})${OR}\\s[^,.;]{0,20}(?:${re.source})`, text);
/** "Go or similar": the choice is left open. */
const open = (text: string, re: RegExp) => matches(`(?:${re.source})\\)?\\s*,?\\s*(?:or|lub|або)\\s+(?:an?\\s+)?(?:similar|other|equivalent|inn|podobn|інш|схож)`, text);
/** The technology only as an example: "a typed language (e.g. Go)". */
const example = (text: string, re: RegExp) => matches(`\\((?:i\\.e|e\\.g|np|such as|for example)[^)]*(?:${re.source})`, text);
/** Yours and the left-out one side by side: "Golang/ Java/ Node", "(Java, Node.js)". */
const listed = (text: string, re: RegExp, own: RegExp) => matches(`(?:${re.source})\\s*(?:\\([^)]*\\))?\\s*/\\s*(?:${own.source})`, text)
  || [...text.matchAll(/\([^)]*\)|[^\s,;()]+(?:\s?\/\s?[^\s,;()]+)+/gu)].some(([part]) => re.test(part) && own.test(part));
/** A choice with more languages of others than of yours, such as "Java, Go, Scala or Python". */
const mostlyOthers = (text: string, own: RegExp) => {
  const mine = Number(own.test(text) && JS_FAMILY.test(text)) + Number(own.test("python") && /python/iu.test(text));
  return mine < OTHERS.filter((re) => re.test(text)).length;
};

export const REASONS = {
  required: "The job asks for it",
  others: "A choice with none of your languages",
  mostly: "A choice with more of others’ languages than yours",
  title: "The title names your technology, but the text asks for this one",
  contradicts: "Required in one place, optional in another",
  list: "Only in a list of technologies",
  weak: "Only some familiarity is asked for",
  maybe: "One of several options",
  elsewhere: "Mentioned, but not as a requirement",
} as const;
export type Reason = keyof typeof REASONS;
/** Optional mentions, and choices that include the user, aren't given at all. */
export type Mention = { technology: Technology; hides: boolean; reason: Reason; line: string };

const MAX_LINE = 500;

function mention(posting: { title: string; description: string }, re: RegExp, mine: Mine): Omit<Mention, "technology"> | null {
  if (!re.test(posting.description)) return null;
  let section: "none" | "other" | (typeof HEADINGS)[number][0] = "none";
  let hide: { reason: Reason; line: string } | undefined;
  let mark: { reason: Reason; line: string } | undefined;
  let kept = false;
  for (const raw of posting.description.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const body = line.replace(BULLET, "");
    if (body === line && line.length < 90) {
      const heading = HEADINGS.find(([, words]) => words.test(line));
      if (heading) section = heading[0];
      else if (!/[.!?]$/.test(line) && !re.test(line) && section !== "none") section = "other";
    }
    for (const part of body.replace(SHORT, "$1.\u2060").split(/(?<=[.;!?])\s+(?=\S)/u)) {
      if (!re.test(part)) continue;
      if (section === "nice" || NICE.test(part)) { kept = true; continue; }
      // "Java and Kotlin or Go": only the half with the technology counts, unless the choice is over all of it.
      const halves = part.replace(/and\/or|or\/and/giu, "or").replace(/i\/lub/giu, "lub").split(/\s(?:and|oraz|та|і|&)\s/iu);
      const scope = halves.length > 1 && WIDE.test(part) ? part : halves.filter((half) => re.test(half)).join(" , ") || part;
      const choice = CHOICE.test(scope), own = mine.own.test(scope), near = beside(scope, re);
      const asked = section === "required" || (section !== "about" && section !== "offer" && EXPERIENCE.test(part));
      const names = new Set((scope.match(LANGUAGE) ?? []).map((name) => name.toLowerCase())).size;
      const rest = body.replace(new RegExp(re.source, "giu"), "").replace(LANGUAGE, "").replace(/[^\p{L}]+/gu, " ").trim();
      const add = (reason: Reason) => {
        const found = { reason, line: part.replaceAll("\u2060", " ").trim().slice(0, MAX_LINE) };
        if (reason === "required" || reason === "others" || reason === "mostly") hide ??= found;
        else mark ??= found;
      };
      const reactToo = mine.react && ((near && /react/iu.test(scope)) || (choice && /react native/iu.test(scope)));
      if ((choice && (own || open(part, re))) || reactToo || listed(scope, re, mine.own)) {
        if (!open(part, re) && !reactToo && mostlyOthers(scope, mine.own)) add(asked ? "mostly" : "elsewhere");
        else kept = true;
      } else if (rest.length < 12 || (names >= 4 && own)) add("list");
      else if (WEAK.test(scope) || WEAK_ALL.test(part)) add("weak");
      else if (ALL.filter(([, other]) => other.re.test(scope)).length < 2 && (near || example(part, re))) add("maybe");
      else if (asked) add(choice ? "others" : "required");
      else add("elsewhere");
    }
  }
  if (hide) {
    if (mine.title.test(posting.title)) return { ...hide, hides: false, reason: "title" };
    return kept && hide.reason !== "mostly" ? { ...hide, hides: false, reason: "contradicts" } : { ...hide, hides: true };
  }
  return mark && !kept ? { ...mark, hides: false } : null;
}

/** The technologies a posting's text needs (`hides`) or names in a way worth a look. */
export const mentionsIn = (posting: { title: string; description: string }, mine: Mine): Mention[] =>
  ALL.flatMap(([technology, { re }]) => { const found = mention(posting, re, mine); return found ? [{ technology, ...found }] : []; });
