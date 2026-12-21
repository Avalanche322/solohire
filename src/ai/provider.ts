import { toJSONSchema, type z } from "zod";

export type AiRequest = { system: string; prompt: string; signal?: AbortSignal };

export interface AiProvider {
  complete(request: AiRequest): Promise<string>;
  completeJson<T>(request: AiRequest & { schema: z.ZodType<T> }): Promise<T>;
  /** A tiny request, to see that the provider answers. */
  test(): Promise<void>;
}

/** A failure worded for the screen. */
export class AiError extends Error {
  constructor(readonly kind: "setup" | "limit" | "timeout" | "answer" | "other", message: string, /** When it makes sense to try again. */ readonly retryAt: Date | null = null) {
    super(message);
    this.name = "AiError";
  }
}

/**
 * The JSON Schema a model gets. Every field is required, since a model leaves out what
 * it may; text lengths are left to Zod.
 */
export function schemaForModel(schema: z.ZodType): Record<string, unknown> {
  const json = toJSONSchema(schema, {
    io: "input",
    override: ({ jsonSchema }) => {
      delete jsonSchema.maxLength;
      delete jsonSchema.default;
      if (jsonSchema.properties) jsonSchema.required = Object.keys(jsonSchema.properties);
    },
  }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}
