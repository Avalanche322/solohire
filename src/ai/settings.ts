import "server-only";

import { db } from "@/db/client";

import { ClaudeAgentProvider } from "./claude-agent";
import { settingsSchema, type Model, type Settings } from "./models";
import type { AiProvider } from "./provider";

export async function loadSettings(): Promise<Settings> {
  return settingsSchema.parse((await db.settings.findUnique({ where: { id: 1 } }))?.data ?? {});
}

export async function storeSettings(data: Settings): Promise<void> {
  await db.settings.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
}

/** The one place that decides who answers, so another provider can be added here. */
export const providerFor = (model: Model): AiProvider => new ClaudeAgentProvider(model);
