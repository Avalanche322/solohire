import { describe, expect, it } from "vitest";

import { titleFits } from "@/sources/titles";

// Titles as the sites wrote them, taken from postings collected on 17 December 2026.
const fits = (wanted: string[], titles: string[]) => titles.filter((title) => titleFits(title, wanted));

describe("matching job titles", () => {
  it("takes the ways sites spell the same job as one", () => {
    expect(fits(["Frontend Developer"], ["Senior Front-End Engineer", "Software Engineer (Front End)", "Frontend-розробник", "Middle/Senior Frontend Dev", "Programista Frontend (k/m/n)"])).toHaveLength(5);
    expect(fits(["Fullstack Developer"], ["Senior Full-stack Developer (Go, Flutter, Cloud)", "Full Stack Developer (React + Python) AI-Powered Products", "AI Full Stack Engineer"])).toHaveLength(3);
    expect(fits(["Node.js Developer"], ["Senior Node.js/Go Developer (AI)", "NodeJS Engineer", "Backend Engineer (Node)"])).toHaveLength(3);
    expect(fits(["React Developer"], ["Senior React.js Engineer", "Frontend Developer (React/TypeScript)"])).toHaveLength(2);
  });

  it("keeps engineering jobs and leaves out others that only mention the word", () => {
    const titles = [
      "Middle AI Engineer", "AI/ML Engineer (LLM, Agents)", "Data Scientist / AI Engineer (GenAI &amp; LLM) (full-remote)", "АІ-Розробник(ця)", "Agentic AI Engineer",
      "AI Product Manager", "Senior Sales Manager (B2B, IT, AI Solutions)", "AI Video Creator", "Game Designer (AI-native)", "Business Analyst (AI,LLM)", "Head of AI",
    ];
    expect(fits(["AI Engineer"], titles)).toEqual(["Middle AI Engineer", "AI/ML Engineer (LLM, Agents)", "Data Scientist / AI Engineer (GenAI &amp; LLM) (full-remote)", "АІ-Розробник(ця)", "Agentic AI Engineer"]);
  });

  it("asks for every word of a title but not its level", () => {
    expect(titleFits("Applied AI Engineer", ["Senior Applied AI Engineer"])).toBe(true);
    expect(titleFits("AI Engineer", ["Applied AI Engineer"])).toBe(false);
    expect(titleFits("Junior Backend Developer", ["Senior Backend Developer"])).toBe(true);
    // A title without a job word asks only for its own words.
    expect(titleFits("Backend Team Lead", ["Backend"])).toBe(true);
    expect(titleFits("Golang Developer", ["Backend"])).toBe(false);
  });

  it("lets everything through when no titles are given", () => {
    expect(titleFits("Anything at all", [])).toBe(true);
    expect(titleFits("Anything at all", ["Senior"])).toBe(true);
  });
});
