import { z } from "zod";

import { scoreLineSchema } from "@/domain/fit";
import type { ApplicationStatus } from "@/generated/prisma/enums";

// What the applications page says about the cards on it.

export const CLOSED: readonly ApplicationStatus[] = ["ACCEPTED", "REJECTED"];
export const SHOWS = { all: "All", open: "In progress", closed: "Closed" } as const;
export type Show = keyof typeof SHOWS;
export const isShown = (status: ApplicationStatus, show: Show) => show === "all" || CLOSED.includes(status) === (show === "closed");

/** "9 applications: 2 drafts, 3 waiting to hear back, 2 in conversation." */
export function summary(statuses: ApplicationStatus[]): string {
  const count = (...wanted: ApplicationStatus[]) => statuses.filter((status) => wanted.includes(status)).length;
  const named = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
  const parts = ([
    [count("DRAFT"), "draft"], [count("SENT"), "waiting to hear back", "waiting to hear back"], [count("SCREENING", "INTERVIEW"), "in conversation", "in conversation"],
    [count("OFFER"), "offer"], [count("ACCEPTED"), "accepted", "accepted"], [count("REJECTED"), "rejected", "rejected"],
  ] as [number, string, string?][]).filter(([number]) => number > 0).map(([number, one, many]) => named(number, one, many));
  return `${named(statuses.length, "application")}: ${parts.join(", ")}.`;
}

/** "5/7 match": the posting's points the profile fully shows. Empty without a score. */
export function matchText(scoreLines: unknown): string {
  const lines = (z.array(scoreLineSchema).safeParse(scoreLines).data ?? []).filter((line) => line.confirmed);
  return lines.length === 0 ? "" : `${lines.filter((line) => line.verdict === "yes").length}/${lines.length} match`;
}
