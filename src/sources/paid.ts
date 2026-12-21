import { LANGUAGE_CODES, type Language } from "./language";
import type { SourceQuery } from "./types";

// What the two paid services share when a search is put into a request.

/** Left-out words a service can be trusted with; "C++" or ".NET" would lose their signs there, so only we check them. */
export const plainWords = (words: string[] = []) => words.filter((word) => /^[\p{L}\p{N} ]+$/u.test(word));

/** "pl" as "Poland". */
export const regionName = (country: string) => new Intl.DisplayNames("en", { type: "region" }).of(country.toUpperCase()) ?? country;

/** The languages to ask for, or null for any. */
export function wantedLanguages({ languages = [], excludeLanguages = [] }: Pick<SourceQuery, "languages" | "excludeLanguages">): Language[] | null {
  if (languages.length === 0 && excludeLanguages.length === 0) return null;
  return LANGUAGE_CODES.filter((code) => (languages.length === 0 || languages.includes(code)) && !excludeLanguages.includes(code));
}
