"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { AiError } from "@/ai/provider";
import { suggestTitles } from "@/ai/suggest-titles";
import { db } from "@/db/client";
import { Experience } from "@/generated/prisma/enums";
import { collectSoon, keepFitting } from "@/sources/collect";
import { LANGUAGE_CODES } from "@/sources/language";
import { PAID, SEARCHABLE } from "@/sources/labels";
import { sourceReady } from "@/sources/ready";

const list = (value: string) => [...new Set(value.split(/[,\n]/).map((word) => word.trim()).filter(Boolean))];
const words = z.string().max(1000).transform(list);
/** As many as the user wants. */
const titles = z.string().transform(list);
/** Hours as typed: empty is no limit. */
const hours = z.string().trim().regex(/^\d{0,3}$/, "Give the hours as a whole number, or leave it empty.").transform((value) => (value ? Number(value) : null)).pipe(z.number().min(1, "Give at least 1 hour, or leave it empty.").max(720, "Give at most 720 hours, which is 30 days.").nullable());

const searchSchema = z.object({
  name: z.string().trim().max(80),
  titles: titles.pipe(z.array(z.string().max(80, "Keep each job title under 80 characters, and separate them with commas.")).min(1, "Add at least one job title.")),
  keywords: words.pipe(z.array(z.string().max(60)).max(10, "Use up to 10 technologies in one search.")),
  byTechnology: z.array(z.enum(SEARCHABLE)),
  excludeWords: words.pipe(z.array(z.string().max(60)).max(30)),
  excludeCompanies: words.pipe(z.array(z.string().max(100)).max(50)),
  maxAgeHours: hours,
  indeedMaxAgeHours: hours,
  cities: words.pipe(z.array(z.string().max(60)).max(20)),
  country: z.string().trim().toLowerCase().regex(/^[a-z]{2}$/, "Use a two-letter country code, such as pl or ua."),
  experience: z.array(z.enum(Experience)),
  sources: z.array(z.enum(SEARCHABLE)).min(1, "Choose at least one site."),
  remoteOnly: z.boolean(),
  languages: z.array(z.enum(LANGUAGE_CODES)),
  excludeLanguages: z.array(z.enum(LANGUAGE_CODES)),
}).refine((search) => !search.languages.some((code) => search.excludeLanguages.includes(code)), "A language can't be both kept and left out.");

export type SearchState = { error: string } | null;

export async function saveSearch(id: string | null, _: SearchState, form: FormData): Promise<SearchState> {
  const text = (name: string) => String(form.get(name) ?? "");
  const parsed = searchSchema.safeParse({
    name: text("name"), titles: text("titles"), keywords: text("keywords"), byTechnology: SEARCHABLE.filter((source) => form.get(`askBy.${source}`) === "technology"), excludeWords: text("excludeWords"), excludeCompanies: text("excludeCompanies"), maxAgeHours: text("maxAgeHours"), indeedMaxAgeHours: text("indeedMaxAgeHours"), cities: text("cities"), country: text("country"),
    experience: form.getAll("experience"), sources: form.getAll("sources"), remoteOnly: form.get("remoteOnly") === "on",
    languages: form.getAll("languages"), excludeLanguages: form.getAll("excludeLanguages"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const data = { ...parsed.data, name: parsed.data.name || parsed.data.titles.join(", ") };
  if (id) {
    await db.savedSearch.update({ where: { id }, data });
    await keepFitting(id);
  }
  else await run((await db.savedSearch.create({ data })).id, data.sources);
  revalidatePath("/searches");
  redirect("/searches");
}

const wantedSchema = z.object({ titles: titles.pipe(z.array(z.string()).min(1)), technologies: words, excludeWords: words });

/** Other titles for the same jobs, from Claude. Nothing is saved. */
export async function suggest(input: z.input<typeof wantedSchema>): Promise<{ titles: string[]; error?: string }> {
  const wanted = wantedSchema.safeParse(input);
  if (!wanted.success) return { titles: [], error: "Add at least one job title first." };
  try {
    return { titles: await suggestTitles(wanted.data) };
  } catch (error) {
    if (!(error instanceof AiError)) console.error("[titles]", error instanceof Error ? error.message : error);
    return { titles: [], error: error instanceof AiError ? error.message : "Claude couldn't suggest titles. Try again." };
  }
}

async function run(id: string, sources: readonly (typeof SEARCHABLE)[number][]) {
  for (const source of sources) if (sourceReady(source)) await collectSoon(id, source);
}

export async function runNow(id: string, source: (typeof SEARCHABLE)[number] | null): Promise<void> {
  const search = await db.savedSearch.findUnique({ where: { id: z.string().parse(id) } });
  if (!search) return;
  // "Check now" leaves out the sources with small quotas; they have buttons of their own.
  const sources = source ? [z.enum(SEARCHABLE).parse(source)] : SEARCHABLE.filter((entry) => !PAID.includes(entry) && search.sources.includes(entry));
  await run(search.id, sources);
  revalidatePath("/searches");
}

export async function setEnabled(id: string, enabled: boolean): Promise<void> {
  await db.savedSearch.update({ where: { id: z.string().parse(id) }, data: { enabled: z.boolean().parse(enabled) } });
  revalidatePath("/searches");
}

/** The postings it found stay. */
export async function deleteSearch(id: string): Promise<void> {
  await db.savedSearch.deleteMany({ where: { id: z.string().parse(id) } });
  revalidatePath("/searches");
  redirect("/searches");
}
