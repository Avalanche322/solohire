import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ClaudeAgentProvider, type Query } from "@/ai/claude-agent";
import { EMPTY_PROFILE, profileSchema, withSections } from "@/domain/profile";

const messages = (...list: object[]): Query => async function* () { for (const message of list) yield message as SDKMessage; };
const success = (part: object) => ({ type: "result", subtype: "success", is_error: false, result: "", ...part });
const ask = (query: Query, timeoutMs?: number) => new ClaudeAgentProvider("sonnet", query, timeoutMs).completeJson({ system: "s", prompt: "p", schema: z.object({ a: z.number() }) });

afterEach(() => vi.unstubAllEnvs());

describe("Claude", () => {
  it("answers in the asked form, without tools, settings or API keys", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-paid");
    let options: Options = {};
    const answer = await ask((input) => { options = input.options; return messages(success({ structured_output: { a: 1 } }))(input); });
    expect(answer).toEqual({ a: 1 });
    expect(options).toMatchObject({ tools: [], settingSources: [], persistSession: false, strictMcpConfig: true });
    expect(options.env).toMatchObject({ CLAUDE_CODE_OAUTH_TOKEN: "test-token" });
    expect(options.env).not.toHaveProperty("ANTHROPIC_API_KEY");
  });
  it("says when the plan's limit is used up, and until when", async () => {
    const rejected = { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1797500000 } };
    await expect(ask(messages(rejected, { type: "result", subtype: "success", is_error: true, result: "limit" }))).rejects.toMatchObject({ kind: "limit", retryAt: expect.any(Date), message: expect.stringMatching(/resets at .*2026/) });
  });
  it("refuses an answer in the wrong form", async () => {
    await expect(ask(messages(success({ structured_output: { a: "x" } })))).rejects.toMatchObject({ kind: "answer" });
    await expect(ask(messages(success({})))).rejects.toMatchObject({ kind: "answer" });
  });
  it("gives up after a while", async () => {
    const hangs: Query = async function* ({ options }) { await new Promise((_, reject) => options.abortController!.signal.addEventListener("abort", () => reject(new Error("aborted")))); yield {} as SDKMessage; };
    await expect(ask(hangs, 20)).rejects.toMatchObject({ kind: "timeout" });
  });
  it("asks for a token when there's none", async () => {
    vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN", "");
    await expect(ask(messages())).rejects.toMatchObject({ kind: "setup" });
  });
});

describe("importing a profile", () => {
  it("takes only the chosen sections and never empties one", () => {
    const current = profileSchema.parse({ name: "Old", email: "old@example.com", summary: "Mine", skills: ["Go"] });
    const next = withSections(current, profileSchema.parse({ ...EMPTY_PROFILE, name: "New", summary: "Theirs", skillGroups: [{ name: "Backend", skills: ["Rust"] }] }), ["contact", "skills"]);
    expect(next).toMatchObject({ name: "New", email: "old@example.com", summary: "Mine", skills: ["Rust"], skillGroups: [{ name: "Backend", skills: ["Rust"] }] });
  });

  it("reads an old flat list of skills as one group, and gives every skill once", () => {
    expect(profileSchema.parse({ skills: ["Go", "SQL"] })).toMatchObject({ skillGroups: [{ name: "", skills: ["Go", "SQL"] }], skills: ["Go", "SQL"] });
    const grouped = profileSchema.parse({ skills: ["stale"], skillGroups: [{ name: "Backend", skills: ["Go", "Go", "SQL"] }, { name: "Tools", skills: ["Docker", "SQL"] }] });
    expect(grouped.skills).toEqual(["Go", "SQL", "Docker"]);
    expect(grouped.skillGroups[0].skills).toEqual(["Go", "SQL"]);
    // Saving with every group removed leaves none, whatever the old list said.
    expect(profileSchema.parse({ skillGroups: [] }).skills).toEqual([]);
  });
});
