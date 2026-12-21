// What the screens say about each source; safe to import in the browser.

import { LOCAL } from "./local/labels";

const HOUR = 3_600_000;

export const SOURCE_LABELS = { DOU: "DOU", DJINNI: "Djinni", LOCAL: LOCAL?.label ?? "Other site", LINKEDIN: "LinkedIn", INDEED: "Indeed", MANUAL: "Added by you" } as const;

export type Searchable = "DOU" | "DJINNI" | "LOCAL" | "LINKEDIN" | "INDEED";
/** The sources this computer reads: a local site only when there is one. */
export const SEARCHABLE = ["DOU", "DJINNI", ...(LOCAL ? ["LOCAL" as const] : []), "LINKEDIN", "INDEED"] as [Searchable, ...Searchable[]];
/** Free sites a new search asks for technologies. */
export const BY_TECHNOLOGY: readonly Searchable[] = ["DJINNI", ...(LOCAL?.byTechnology ? ["LOCAL" as const] : [])];

/** Sources that charge for every posting: read once a day at an hour of your choice, with all of a search's titles in one request. */
export const PAID: readonly Searchable[] = ["LINKEDIN", "INDEED"];
/** The sites read for free, every few hours. */
export const BOARDS: readonly Searchable[] = SEARCHABLE.filter((source) => !PAID.includes(source));
/** "DOU and Djinni" */
export const names = (sources: readonly Searchable[]) => new Intl.ListFormat("en-GB").format(sources.map((source) => SOURCE_LABELS[source]));
/** How much experience each level of a search stands for. */
export const EXPERIENCE_LABELS = { JUNIOR: "Up to 1 year", MIDDLE: "1–3 years", SENIOR: "3–5 years", LEAD: "5+ years" } as const;
/** The variable in .env.local a source needs. */
export const KEY_NAMES: Partial<Record<Searchable, string>> = { LINKEDIN: "APIFY_TOKEN", INDEED: "THEIRSTACK_API_KEY" };

/** How often each source is read; the daily ones go by their hour instead. */
export const EVERY_MS = { DOU: 4 * HOUR, DJINNI: 4 * HOUR, LOCAL: LOCAL?.everyMs ?? 4 * HOUR, LINKEDIN: 24 * HOUR, INDEED: 24 * HOUR } as const;

export const hourText = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
