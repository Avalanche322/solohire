import { REASONS, TECHNOLOGIES, technologyOf, type Reason, type Technology } from "@/sources/left-out";
import { leftOut } from "@/sources/titles";

// Why a search leaves a posting out, or what in it is worth a look, for the screen.

export type Note = { name: string; hides: boolean; why: string; line: string };
type Posting = { titleWords: string[]; mentions: { technology: string; hides: boolean; reason: string; line: string }[] };

/** What a search's left-out words find in a posting, what hides it first. */
export function notesFor(posting: Posting, excludeWords: readonly string[]): Note[] {
  const notes = new Map<string, Note>();
  for (const word of excludeWords) {
    const asks = leftOut(word);
    if (asks.length > 0 && asks.every((part) => posting.titleWords.includes(part))) {
      notes.set(word, { name: word, hides: true, why: "In the title", line: "" });
      continue;
    }
    const technology = technologyOf(word);
    const found = technology && posting.mentions.find((mention) => mention.technology === technology);
    if (found) notes.set(technology, { name: TECHNOLOGIES[technology as Technology].name, hides: found.hides, why: REASONS[found.reason as Reason] ?? "", line: found.line });
  }
  return [...notes.values()].sort((a, b) => Number(b.hides) - Number(a.hides));
}
