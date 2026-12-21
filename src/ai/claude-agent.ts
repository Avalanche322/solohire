import "server-only";

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { query, type Options, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { z } from "zod";

import { AiError, schemaForModel, type AiProvider, type AiRequest } from "./provider";

// Claude on the user's own subscription, through the Agent SDK. It's used as a
// plain model: no tools, none of the user's Claude Code settings, nothing saved.

const TIMEOUT_MS = 5 * 60_000;

export type Query = (input: { prompt: string; options: Options }) => AsyncIterable<SDKMessage>;

/** Only what the process needs. API keys stay out: they'd win over the subscription and be billed. */
function environment(token: string): Record<string, string | undefined> {
  const { PATH, HOME, TMPDIR, LANG, USER } = process.env;
  return { PATH, HOME, TMPDIR, LANG, USER, CLAUDE_CODE_OAUTH_TOKEN: token };
}

const SETUP = "Claude isn't connected. Run `claude setup-token`, put the token in .env.local as CLAUDE_CODE_OAUTH_TOKEN and restart the app.";

export class ClaudeAgentProvider implements AiProvider {
  constructor(private readonly model: string, private readonly ask: Query = query, private readonly timeoutMs = TIMEOUT_MS) {}

  async complete(request: AiRequest): Promise<string> {
    return (await this.run(request)).text;
  }

  async completeJson<T>(request: AiRequest & { schema: z.ZodType<T> }): Promise<T> {
    const { structured } = await this.run(request, schemaForModel(request.schema));
    const parsed = request.schema.safeParse(structured);
    if (!parsed.success) throw new AiError("answer", "Claude's answer didn't have the expected form. Try again.");
    return parsed.data;
  }

  async test(): Promise<void> {
    await this.complete({ system: "Answer with the single word OK.", prompt: "Are you there?" });
  }

  private async run({ system, prompt, signal }: AiRequest, schema?: Record<string, unknown>): Promise<{ text: string; structured: unknown }> {
    const token = process.env.CLAUDE_CODE_OAUTH_TOKEN;
    if (!token) throw new AiError("setup", SETUP);

    const abortController = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      abortController.abort();
    }, this.timeoutMs);
    const cancel = () => abortController.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    const cwd = await mkdtemp(path.join(tmpdir(), "jobdesk-"));
    let limitResets: number | null | undefined;
    try {
      const messages = this.ask({
        prompt,
        options: {
          abortController, cwd, systemPrompt: system, model: this.model, env: environment(token),
          tools: [], settingSources: [], strictMcpConfig: true, persistSession: false, maxTurns: 5,
          ...(schema ? { outputFormat: { type: "json_schema", schema } } : {}),
        },
      });
      for await (const message of messages) {
        if (message.type === "rate_limit_event" && message.rate_limit_info.status === "rejected") limitResets = message.rate_limit_info.resetsAt ?? null;
        if (message.type === "assistant" && message.error === "rate_limit") limitResets ??= null;
        if (message.type === "assistant" && (message.error === "authentication_failed" || message.error === "oauth_org_not_allowed")) throw new AiError("setup", "Claude refused the token. Run `claude setup-token` again and replace it in .env.local.");
        if (message.type !== "result") continue;
        if (message.subtype === "success" && !message.is_error) return { text: message.result, structured: message.structured_output };
        if (limitResets !== undefined) throw limit(limitResets);
        if (message.subtype === "error_max_structured_output_retries") throw new AiError("answer", "Claude's answer didn't have the expected form. Try again.");
        throw new AiError("other", "Claude couldn't answer. Try again.");
      }
      throw new AiError("other", "Claude stopped without an answer. Try again.");
    } catch (error) {
      if (error instanceof AiError) throw error;
      if (timedOut) throw new AiError("timeout", "Claude took too long to answer. Try again.");
      signal?.throwIfAborted();
      if (limitResets !== undefined) throw limit(limitResets);
      console.error("[claude]", error instanceof Error ? error.message.replaceAll(token, "…") : "failed");
      throw new AiError("other", "Claude couldn't be started. See the app's log.");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      await rm(cwd, { recursive: true, force: true });
    }
  }
}

function limit(resetsAt: number | null): AiError {
  const when = resetsAt ? ` It resets at ${new Date(resetsAt * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.` : "";
  const retryAt = new Date(Math.max(resetsAt ? resetsAt * 1000 : Date.now() + 30 * 60_000, Date.now() + 60_000));
  return new AiError("limit", `Your Claude plan's limit is used up.${when}`, retryAt);
}
