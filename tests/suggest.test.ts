import { beforeEach, describe, expect, it, vi } from "vitest";

import { AiError } from "@/ai/provider";
import { usable } from "@/ai/suggest-titles";
import { suggest } from "@/app/searches/actions";

const claude = vi.hoisted(() => ({ answer: async (): Promise<{ titles: string[] }> => ({ titles: [] }), prompts: [] as string[] }));
vi.mock("@/ai/claude-agent", () => ({ ClaudeAgentProvider: class { completeJson = async ({ prompt }: { prompt: string }) => { claude.prompts.push(prompt); return claude.answer(); } } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeEach(() => { claude.prompts = []; });

describe("suggesting titles", () => {
  it("leaves out titles the search has, would hide, or can't hold", () => {
    expect(usable(["Full Stack", " Web Developer ", "web developer", "Java Developer", "JavaScript Engineer", "A, B", "", "Full-Stack"], { titles: ["full-stack"], excludeWords: ["Java"] })).toEqual(["Full Stack", "Web Developer", "JavaScript Engineer"]);
  });

  it("asks about what is in the form and gives Claude's titles", async () => {
    claude.answer = async () => ({ titles: ["AI Developer", "AI Engineer"] });
    expect(await suggest({ titles: "AI Engineer, ", technologies: "RAG", excludeWords: "Java, Intern" })).toEqual({ titles: ["AI Developer"] });
    expect(claude.prompts[0]).toContain('{"titles":["AI Engineer"],"technologies":["RAG"],"excludeWords":["Java","Intern"]}');
  });

  it("says what went wrong, and doesn't ask without a title", async () => {
    claude.answer = async () => { throw new AiError("limit", "Your Claude plan's limit is used up."); };
    expect(await suggest({ titles: "AI Engineer", technologies: "", excludeWords: "" })).toEqual({ titles: [], error: "Your Claude plan's limit is used up." });
    expect(await suggest({ titles: " ,", technologies: "", excludeWords: "" })).toMatchObject({ titles: [], error: expect.stringContaining("at least one") });
    expect(claude.prompts).toHaveLength(1);
  });
});
