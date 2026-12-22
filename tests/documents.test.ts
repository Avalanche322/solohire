import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";

import { letterHtml, resumeHtml } from "@/documents/html";
import { fileName } from "@/documents/load";
import { printPdf } from "@/documents/pdf";
import { assembleLetter, assembleResume, emptyJobs, jobNumbers, languagesOf, languagesText, letterPlain, letterTexts, numberedProfile, resumeSchema, resumeTexts, type ResumeDraft } from "@/domain/document";
import { checkFacts } from "@/domain/fact-check";
import { profileSchema, techOnce } from "@/domain/profile";

const profile = profileSchema.parse({
  name: "Olena Testova", headline: "Senior Backend Engineer", email: "olena@example.com", phone: "+48 600 000 000", location: "Wrocław, Poland",
  links: [{ label: "GitHub", url: "github.com/olena" }, { label: "Bad", url: "javascript:alert(1)" }], summary: "Backend engineer building payment systems.",
  experience: [
    { role: "Senior Go Developer", company: "Example Pay (Client Co)", location: "Łódź", start: "March 2022", end: "Present", tech: "Go, PostgreSQL, Kafka", bullets: ["Cut settlement time from 40 to 6 minutes for 1.2 million daily payments", "Led a team of 4 engineers"] },
    { role: "Backend Developer", company: "Sample Soft", start: "2019", end: "2022", bullets: ["Built a PostgreSQL reporting service used by 30 clients"] },
  ],
  projects: [{ name: "Tiny Queue", url: "github.com/olena/queue", bullets: ["Wrote a job queue in Go"] }, { name: "Garden", bullets: ["Planted tulips"] }],
  skillGroups: [{ name: "Backend", skills: ["Go", "PostgreSQL", "Kafka"] }, { name: "DevOps", skills: ["Docker"] }], languages: [{ name: "English", level: "C1" }],
  certifications: [{ name: "Azure Fundamentals (AZ-900)", url: "learn.microsoft.com/azure-900" }],
});
const draft = (part: Partial<ResumeDraft> = {}): ResumeDraft => ({ headline: "Senior Go Developer", summary: "Builds payment systems in Go.", experience: [{ job: 1, points: [{ from: [1], text: "Cut settlement from 40 to 6 minutes" }] }], projects: [], skills: [3, 1, 99, 1], ...part });
const posting = "Senior Go Developer. We need Kubernetes and Terraform. Our platform runs on AWS, so you will own the cloud setup.";

describe("putting a resume together", () => {
  it("takes jobs, dates and contacts from the profile and keeps every job", () => {
    const resume = assembleResume(profile, draft());
    expect(resume.experience.map((job) => [job.company, job.start, job.tech, job.bullets.length])).toEqual([["Example Pay (Client Co)", "March 2022", "Go, PostgreSQL, Kafka", 1], ["Sample Soft", "2019", "", 1]]);
    // The job the draft left empty has the profile's first fact, word for word.
    expect([resume.experience[1].bullets, emptyJobs(resume)]).toEqual([["Built a PostgreSQL reporting service used by 30 clients"], []]);
    // The chosen skills stay in the profile's groups, the most relevant first; a group with none chosen goes.
    expect(resume).toMatchObject({ contact: { name: "Olena Testova" }, skills: [{ name: "Backend", skills: ["Kafka", "Go"] }], projects: [] });
    expect(assembleResume(profile, draft({ skills: [] })).skills).toEqual([{ name: "Backend", skills: ["Go", "PostgreSQL", "Kafka"] }, { name: "DevOps", skills: ["Docker"] }]);
  });

  it("is laid out as your own resume: About, Skills, Experience, Education, Other", () => {
    const html = resumeHtml({ ...assembleResume(profile, draft()), education: [{ degree: "MSc Computer Science", school: "Lviv Polytechnic", start: "2024", end: "2025", notes: "" }] }, "clear");
    const order = ["ABOUT", "SKILLS", "EXPERIENCE", "EDUCATION", "OTHER"].map((title) => html.indexOf(`<h2>${title[0]}${title.slice(1).toLowerCase()}</h2>`));
    expect(order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1]))).toBe(true);
    expect(html).toContain("<strong>Backend:</strong> Kafka, Go");
    expect(html).toContain('<p class="tech"><b>Tech:</b> Go, PostgreSQL, Kafka</p>');
    expect(html).toContain('Example Pay <span class="client">(Client Co)</span>');
    expect(html).toContain("<strong>Lviv Polytechnic</strong> - MSc Computer Science, 2024 – 2025");
    expect(html).toContain('<a href="https://learn.microsoft.com/azure-900">Azure Fundamentals (AZ-900)</a>');
    expect(html).toContain('<p class="contact">Wrocław, Poland, +48 600 000 000, <a href="mailto:olena@example.com">');
  });

  it("names each technology of a job once, also in a resume written before", () => {
    const doubled = "TypeScript, React, Redux, typescript, Redis (7, cluster), MUI";
    const once = "TypeScript, React, Redux, Redis (7, cluster), MUI";
    expect([techOnce(doubled), techOnce("Go,  Kafka"), techOnce("")]).toEqual([once, "Go,  Kafka", ""]);
    const own = profileSchema.parse({ ...profile, experience: [{ ...profile.experience[0], tech: doubled }, profile.experience[1]] });
    expect(own.experience[0].tech).toBe(once);
    const written = assembleResume(profile, draft());
    expect(resumeSchema.parse({ ...written, experience: [{ ...written.experience[0], tech: doubled }] }).experience[0].tech).toBe(once);
  });
  it("gives a project its link and its technologies on lines of their own", () => {
    const old = { name: "Tiny Queue", url: "https://github.com/olena/queue", bullets: ["Tech: Go, Redis (7.2).", "Wrote a job queue in Go"] };
    const own = profileSchema.parse({ ...profile, projects: [old, { name: "Site", url: "olena.dev", tech: "Astro", bullets: ["Tech: kept as it is"] }] });
    expect(own.projects).toMatchObject([{ tech: "Go, Redis (7.2)", bullets: ["Wrote a job queue in Go"] }, { tech: "Astro", bullets: ["Tech: kept as it is"] }]);
    const resume = resumeSchema.parse({ ...assembleResume(profile, draft()), projects: [old, own.projects[1]] });
    const html = resumeHtml(resume, "modern");
    expect(html).toContain('<strong>Tiny Queue</strong></div></div><p class="tech"><b>GitHub:</b> <a href="https://github.com/olena/queue">https://github.com/olena/queue</a></p><p class="tech"><b>Tech:</b> Go, Redis (7.2)</p><ul><li>Wrote a job queue in Go</li></ul>');
    expect(html).toContain('<b>Link:</b> <a href="https://olena.dev">olena.dev</a>');
    expect(checkFacts([{ where: "x", text: "Used Redis" }], own, posting, "")).toEqual([]);
  });

  it("reads resumes saved with a flat list of skills", () => {
    expect(resumeSchema.parse({ ...assembleResume(profile, draft()), skills: ["Go", "SQL"] }).skills).toEqual([{ name: "", skills: ["Go", "SQL"] }]);
  });
  it("drops points that aren't written from that job's own facts", () => {
    const points = [{ from: [3], text: "Another job's fact" }, { from: [], text: "No source" }, { from: [99], text: "No such fact" }, { from: [1, 2], text: "Kept" }];
    const resume = assembleResume(profile, draft({ experience: [{ job: 1, points }, { job: 2, points: [{ from: [3], text: "Own" }] }, { job: 7, points: [{ from: [1], text: "Invented job" }] }], projects: [{ project: 1, points: [{ from: [4], text: "Queue" }] }] }));
    expect(resume.experience.map((job) => job.bullets)).toEqual([["Kept"], ["Own"]]);
    expect(resume.projects).toMatchObject([{ name: "Tiny Queue", bullets: ["Queue"] }]);
  });
  it("gives the model no contact details", () => {
    expect(numberedProfile(profile)).not.toMatch(/Testova|example\.com|600|github/);
  });
});

describe("the fact check", () => {
  const found = (text: string, own?: string) => checkFacts([{ where: "x", text, own }], profile, posting, "Acme Cloud").flatMap((doubt) => doubt.found);
  it("lets the profile's own facts through, however they're worded", () => {
    expect(found("Cut settlement time from 40 to six minutes for 1.2 million payments. Led four engineers with Golang, Postgres and Kafka-based services.")).toEqual([]);
    expect(found("I joined Example Pay in March 2022. At Acme Cloud, I’d bring Go and PostgreSQL’s strengths.")).toEqual([]);
    expect(found("Docker images in Wrocław; speaks English (C1)")).toEqual([]);
  });
  it("marks invented numbers, names and technologies", () => {
    expect(found("Cut costs by 35% at Google with Rust")).toEqual(["35%", "Google", "Rust"]);
    expect(found("Eight years of experience, AWS certified")).toEqual(["Eight", "AWS"]);
    expect(found("Holds a C2 certificate and knows C++")).toEqual(["C2", "C++"]);
  });
  it("catches what the posting asks for, also at the start of a sentence or in lower case", () => {
    expect(found("Terraform modules. Ran kubernetes clusters.")).toEqual(["Terraform", "kubernetes"]);
    expect(checkFacts([{ where: "x", text: "Knows Terraform" }], profile, posting)[0].inPosting).toBe(true);
    expect(checkFacts([{ where: "x", text: "Knows Haskell" }], profile, posting)[0].inPosting).toBe(false);
  });
  it("marks a number moved over from another job", () => {
    const resume = assembleResume(profile, draft({ experience: [{ job: 2, points: [{ from: [3], text: "Built a reporting service for 40 clients" }] }] }));
    expect(checkFacts(resumeTexts(resume, profile), profile, posting)).toMatchObject([{ where: "Sample Soft", found: ["40"] }]);
  });
});

describe("a changed job title", () => {
  it("is checked against the profile, and its points against its own job", () => {
    const resume = assembleResume(profile, draft());
    resume.experience[1] = { ...resume.experience[1], role: "Kubernetes Lead", bullets: ["Built a reporting service for 40 clients"] };
    expect(jobNumbers(profile, resume.experience)).toEqual([0, 1]);
    expect(checkFacts(resumeTexts(resume, profile), profile, posting)).toMatchObject([{ where: "the job title at Sample Soft", found: ["Kubernetes", "Lead"] }, { where: "Sample Soft", found: ["40"] }]);
    expect(resumeHtml(resume, "modern")).toContain("Kubernetes Lead");
  });
  it("may have other dates, and a year the profile doesn't have is pointed at", () => {
    const resume = assembleResume(profile, draft());
    const dated = (start: string) => ({ ...resume, experience: [{ ...resume.experience[0], start }, resume.experience[1]] });
    expect(jobNumbers(profile, dated("2019").experience)).toEqual([0, 1]);
    expect(checkFacts(resumeTexts(dated("2019"), profile), profile, posting)).toEqual([]);
    expect(checkFacts(resumeTexts(dated("2012"), profile), profile, posting)).toMatchObject([{ where: "the dates at Example Pay (Client Co)", found: ["2012"] }]);
  });
  it("may have other languages, and one the profile doesn't have is pointed at", () => {
    const resume = assembleResume(profile, draft());
    expect(languagesOf("English: C1\n\n  Polish  :B2 \nGerman")).toEqual([{ name: "English", level: "C1" }, { name: "Polish", level: "B2" }, { name: "German", level: "" }]);
    expect(languagesOf(languagesText(resume.languages))).toEqual(resume.languages);
    expect(resumeTexts(resume, profile).filter((text) => text.where === "Languages")).toEqual([]);
    const changed = { ...resume, languages: [...resume.languages, { name: "Klingon", level: "C2" }] };
    expect(resumeTexts(changed, profile).filter((text) => text.where === "Languages")).toEqual([{ where: "Languages", text: "Klingon: C2" }]);
  });
  it("is told apart by its title or end when the start of one of two at a company changes", () => {
    const job = { location: "", tech: "", bullets: [], company: "Same" };
    const two = [{ ...job, role: "Senior", start: "2022", end: "2024" }, { ...job, role: "Junior", start: "2020", end: "2022" }];
    const known = { ...profile, experience: two };
    expect(jobNumbers(known, [{ ...two[1], start: "2019" }])).toEqual([1]);
    expect(jobNumbers(known, [{ ...two[1], start: "2019", role: "Developer" }, two[0]])).toEqual([1, 0]);
    expect(jobNumbers(known, [{ ...two[0], start: "2020" }])).toEqual([0]);
  });
  it("keeps apart two jobs begun together at one company", () => {
    const job = { location: "", start: "2020", end: "", tech: "", bullets: [], company: "Same" };
    const twins = { ...profile, experience: [{ ...job, role: "A" }, { ...job, role: "B" }] };
    expect(jobNumbers(twins, [{ ...job, role: "Changed" }, { ...job, role: "A" }, { ...job, role: "Third" }])).toEqual([1, 0, -1]);
  });
});

describe("the printed page", () => {
  it("escapes what it's given and links only to web addresses", () => {
    const html = resumeHtml(assembleResume(profile, draft({ headline: `<script>alert("x")</script>` })), "modern");
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/href="javascript/i);
    expect(html).toContain(`href="https://github.com/olena"`);
  });
  it("names files safely", () => {
    expect(fileName("RESUME", "AI Engineer", "Olena Testova")).toBe("CV_AI_Engineer_Olena_Testova.pdf");
    expect(fileName("RESUME", "DevOps / Full-Stack: Node.js, C# (Łódź)", "Олена Тестова")).toBe("CV_DevOps_Full-Stack_Node.js_C#_Łódź_Олена_Тестова.pdf");
    expect(fileName("LETTER", "AI Engineer", "Olena Testova")).toBe("Cover_Letter_AI_Engineer_Olena_Testova.pdf");
    expect(fileName("LETTER", "", "")).toBe("Cover_Letter.pdf");
  });
  it("becomes an A4 PDF with real text, Polish letters included", async () => {
    const letter = assembleLetter(profile, ["First paragraph about Kraków.", "Second one."], new Date(2026, 11, 16));
    expect(letterTexts(letter)).toHaveLength(2);
    expect(letterPlain(letter)).toBe(`Hello, hope you're doing well!\n\nFirst paragraph about Kraków.\n\nSecond one.\n\nBest regards,\nOlena Testova`);
    for (const [html, expected] of [[resumeHtml(assembleResume(profile, draft()), "classic"), ["Wrocław", "Kafka, Go", "Cut settlement from 40 to 6 minutes"]], [letterHtml(letter, "modern"), ["Hello, hope you're doing well!", "Kraków", "16 December 2026", "Olena Testova"]]] as const) {
      const pdf = await getDocumentProxy(new Uint8Array(await printPdf(html)));
      const { text, totalPages } = await extractText(pdf, { mergePages: true });
      for (const part of expected) expect(text.replace(/\s+/g, " ")).toContain(part);
      expect(totalPages).toBe(1);
      const [, , width, height] = (await pdf.getPage(1)).view;
      expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);
    }
  }, 60_000);
});
