import { z } from "zod";

// Which Claude model does what. Reading a text is easier than judging it or writing one, so they are chosen apart.

export const MODELS = { haiku: "Haiku", sonnet: "Sonnet", opus: "Opus" } as const;
export type Model = keyof typeof MODELS;

export const modelSchema = z.enum(["haiku", "sonnet", "opus"]);
export const settingsSchema = z.object({
  reading: modelSchema.catch("sonnet").default("sonnet"),
  scoring: modelSchema.catch("sonnet").default("sonnet"),
  writing: modelSchema.catch("sonnet").default("sonnet"),
  /** The hour LinkedIn and Indeed are checked each day, on this computer's clock. */
  linkedinHour: z.coerce.number().int().min(0).max(23).catch(9).default(9),
});
export type Settings = z.output<typeof settingsSchema>;

export const AI_LANE = "ai:claude";
