"use server";

import { revalidatePath } from "next/cache";

import { modelSchema, settingsSchema } from "@/ai/models";
import { AiError } from "@/ai/provider";
import { providerFor, storeSettings } from "@/ai/settings";

export type SettingsState = { ok: boolean; text: string } | null;

export async function saveSettings(_: SettingsState, form: FormData): Promise<SettingsState> {
  await storeSettings(settingsSchema.parse({ reading: form.get("reading"), scoring: form.get("scoring"), writing: form.get("writing"), linkedinHour: form.get("linkedinHour") }));
  revalidatePath("/settings");
  return { ok: true, text: "Saved" };
}

/** Asks the chosen models for one word each, so a token or plan problem shows here. */
export async function testModels(_: SettingsState, form: FormData): Promise<SettingsState> {
  const models = new Set(["reading", "scoring", "writing"].map((task) => modelSchema.parse(form.get(task))));
  try {
    await Promise.all([...models].map((model) => providerFor(model).test()));
    return { ok: true, text: "Claude answers." };
  } catch (error) {
    if (error instanceof AiError) return { ok: false, text: error.message };
    throw error;
  }
}
