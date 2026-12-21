// Tells which language a posting is written in from its own words, without a model.
// Safe to import in the browser.

export const LANGUAGES = { en: "English", pl: "Polish", uk: "Ukrainian", de: "German", ru: "Russian" } as const;
export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_CODES = Object.keys(LANGUAGES) as Language[];

// Short words every text in the language is full of, few of them shared with the others.
const WORDS: Record<Language, string[]> = {
  en: ["the", "and", "of", "to", "with", "for", "you", "we", "our", "are", "is", "will", "be", "your", "in", "on", "as", "or", "experience", "team", "skills", "work"],
  pl: ["i", "w", "z", "na", "do", "oraz", "się", "jest", "dla", "będzie", "nie", "że", "lub", "od", "przez", "pracy", "doświadczenie", "zespół", "wymagania", "oferujemy", "znajomość", "jako", "praca", "obowiązki", "projektów", "naszego", "mile", "widziane"],
  uk: ["і", "та", "з", "в", "у", "на", "до", "що", "для", "ми", "від", "досвід", "роботи", "буде", "або", "як", "це", "нас", "вас", "знання", "команди", "вимоги"],
  de: ["und", "der", "die", "das", "mit", "für", "wir", "sie", "ist", "zu", "auf", "ein", "eine", "den", "von", "bei", "oder", "nicht", "erfahrung", "du", "dich", "deine", "kenntnisse"],
  ru: ["и", "в", "с", "на", "для", "мы", "от", "опыт", "работы", "будет", "или", "как", "что", "это", "нас", "вас", "знание", "команды", "требования"],
};
const LOOKUP = new Map<string, Language[]>();
for (const [language, words] of Object.entries(WORDS) as [Language, string[]][]) for (const word of words) LOOKUP.set(word, [...(LOOKUP.get(word) ?? []), language]);

// Letters only one of these languages uses.
const LETTERS: [Language, RegExp][] = [["pl", /[ąćęłńśźż]/g], ["uk", /[іїєґ]/g], ["ru", /[ыэъё]/g], ["de", /[äöüß]/g]];

/**
 * The language most of the text is in, or "" when there is too little text or no
 * clear winner. A posting in English with a Polish benefits list stays English.
 */
export function languageOf(text: string): Language | "" {
  const lower = text.toLowerCase().slice(0, 20_000);
  const score: Record<Language, number> = { en: 0, pl: 0, uk: 0, de: 0, ru: 0 };
  let words = 0;
  for (const word of lower.match(/\p{L}+/gu) ?? []) {
    words++;
    for (const language of LOOKUP.get(word) ?? []) score[language]++;
  }
  // A letter is weaker evidence than a word: names and places carry them too.
  for (const [language, letters] of LETTERS) score[language] += (lower.match(letters)?.length ?? 0) / 4;
  const [first, second] = (Object.entries(score) as [Language, number][]).sort((a, b) => b[1] - a[1]);
  if (words < 15 || first[1] < 5 || first[1] < second[1] * 1.5) return "";
  return first[0];
}
