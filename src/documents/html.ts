import type { Letter, Resume } from "@/domain/document";

// A document as one self-contained HTML page, A4. The preview shows this page and
// Chrome prints the same one, so the PDF looks like the preview.

/** The first is what a new document gets. Clear has the fonts, sizes and colours of your own resume. */
export const THEMES = { modern: "Modern", clear: "Clear", classic: "Classic" } as const;
export type Theme = keyof typeof THEMES;
export const themeOf = (value: string): Theme => (Object.hasOwn(THEMES, value) ? (value as Theme) : "modern");

const escape = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const join = (parts: string[], separator: string) => parts.filter(Boolean).map(escape).join(separator);

function link(url: string, label = url): string {
  const address = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  if (!URL.canParse(address) || /^[a-z][a-z\d+.-]*:(?!\/\/)/i.test(url)) return escape(label);
  return `<a href="${escape(address)}">${escape(label)}</a>`;
}

const BASE = `
@page { size: A4; margin: 15mm 17mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { color-scheme: light; background: #fff; }
body { color: #1c1c1c; font-size: 10.25pt; line-height: 1.42; overflow-wrap: anywhere; -webkit-print-color-adjust: exact; }
@media screen { body { max-width: 210mm; min-height: 297mm; margin: 0 auto; padding: 15mm 17mm; } }
a { color: inherit; text-decoration: none; }
h1 { font-size: 21pt; line-height: 1.15; }
h2 { break-after: avoid; text-transform: uppercase; letter-spacing: .02em; }
section { margin-top: 13pt; }
.entry { margin-top: 8pt; }
.entry:first-of-type { margin-top: 0; }
.head { display: flex; justify-content: space-between; gap: 14pt; break-after: avoid; break-inside: avoid; }
.head strong { font-weight: 600; }
.dates { white-space: nowrap; color: #555; }
.head .client { font-weight: 400; }
.links { margin-top: 1pt; font-size: 9.25pt; color: #444; }
.tech { margin-top: 1.5pt; font-style: italic; font-size: .92em; color: #444; }
.tech b { font-weight: 700; }
.tech a { text-decoration: underline; }
.groups p + p { margin-top: 1.5pt; }
.other h3 { font-size: 1em; font-weight: 700; break-after: avoid; }
.other h3 + ul { margin-top: 1.5pt; }
.other p { margin-top: 3pt; }
ul { margin: 2.5pt 0 0 13pt; }
li { margin-top: 2pt; break-inside: avoid; }
p { orphans: 3; widows: 3; }
.letter p { margin-top: 10pt; white-space: pre-line; }
.letter .date { margin-top: 22pt; }
.letter { font-size: 11pt; line-height: 1.55; }
`;

const STYLES: Record<Theme, string> = {
  clear: `
body { font-family: Arial, "Helvetica Neue", Helvetica, sans-serif; font-size: 14pt; line-height: 1.15; color: #434343; }
h1 { font-size: 22pt; font-weight: 700; color: #1200cc; }
.headline { font-size: 16pt; margin-top: 3pt; color: #555; }
.contact, .links { font-size: 14pt; line-height: 1.3; color: #555; }
.contact { margin-top: 2pt; }
.links { margin-top: 0; }
.links a, .contact a, .other a { text-decoration: underline; color: #000; }
.tech a { color: #1200cc; }
h2 { font-size: 14pt; font-weight: 700; letter-spacing: 0; color: #1200cc; margin-bottom: 4pt; }
section { margin-top: 16pt; }
section > p { line-height: 1.43; }
.groups { line-height: 1.5; }
.entry { margin-top: 13pt; }
.dates, .head .client { font-size: 12pt; color: #434343; }
.head { align-items: baseline; }
.tech { font-size: 12pt; margin-top: 3pt; }
ul { margin: 10pt 0 0 36pt; }
li { margin-top: 0; }
li::marker { color: #000; }
.other h3 + ul { margin: 3pt 0 0 18pt; }
.other li + li { margin-top: 3pt; }
.other p { margin-top: 6pt; }
.letter { font-size: 12pt; line-height: 1.45; }
`,
  classic: `
body { font-family: Georgia, "Times New Roman", serif; }
header { text-align: center; }
h1 { font-weight: 400; letter-spacing: .01em; }
.headline { font-style: italic; margin-top: 3pt; }
.contact { margin-top: 5pt; font-size: 9.25pt; color: #444; }
h2 { font-size: 11.5pt; font-weight: 700; border-bottom: .75pt solid #999; padding-bottom: 2pt; margin-bottom: 6pt; }
`,
  modern: `
body { font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; font-size: 9.75pt; }
h1 { font-weight: 700; letter-spacing: -.015em; color: #1f4f7a; }
.headline { font-size: 11.5pt; margin-top: 2pt; }
.contact { margin-top: 6pt; font-size: 9pt; color: #444; }
h2 { font-size: 11pt; font-weight: 700; color: #1f4f7a; margin-bottom: 5pt; }
.letter { font-size: 10.5pt; }
`,
};

function page(title: string, theme: Theme, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${BASE}${STYLES[theme]}</style></head><body>${body}</body></html>`;
}

/** Name, headline, then where you are and how to reach you on one line, and your links on the next. */
function header(contact: Resume["contact"], headline: string): string {
  const reach = [escape(contact.location), escape(contact.phone), contact.email && `<a href="mailto:${escape(contact.email)}">${escape(contact.email)}</a>`].filter(Boolean);
  const links = contact.links.filter((entry) => entry.url).map((entry) => link(entry.url, entry.url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")));
  return `<header><h1>${escape(contact.name)}</h1>${headline ? `<p class="headline">${escape(headline)}</p>` : ""}${reach.length > 0 ? `<p class="contact">${reach.join(", ")}</p>` : ""}${links.length > 0 ? `<p class="links">${links.join(" &nbsp;|&nbsp; ")}</p>` : ""}</header>`;
}

const section = (title: string, content: string) => (content ? `<section><h2>${title}</h2>${content}</section>` : "");
const list = (bullets: string[]) => (bullets.some(Boolean) ? `<ul>${bullets.filter(Boolean).map((bullet) => `<li>${escape(bullet)}</li>`).join("")}</ul>` : "");
const entry = (title: string, dates: string, more: string) => `<div class="entry"><div class="head"><div>${title && `<strong>${title}</strong>`}</div>${dates ? `<div class="dates">${dates}</div>` : ""}</div>${more}</div>`;
const tech = (text: string) => (text ? `<p class="tech"><b>Tech:</b> ${escape(text)}</p>` : "");
/** A project's address on a line of its own, named after the site when that's GitHub. */
const address = (url: string) => (url ? `<p class="tech"><b>${/^(https?:\/\/)?(www\.)?github\.com\//i.test(url) ? "GitHub" : "Link"}:</b> ${link(url)}</p>` : "");
const strong = (text: string) => (text ? `<strong>${escape(text)}</strong>` : "");

/** "Roku (GlobalLogic)": the client in brackets isn't bold. */
function company(name: string): string {
  const [, main, client] = /^(.*?)\s*(\([^()]*\))$/.exec(name) ?? [, name, ""];
  return `${escape(main)}${client ? ` <span class="client">${escape(client)}</span>` : ""}`;
}

/**
 * The order and the parts follow your own resume: About, Skills, Experience, Projects, Education, Other.
 * As there, a job shows no city and a certificate no issuer.
 */
export function resumeHtml(resume: Resume, theme: Theme): string {
  const groups = resume.skills.filter((group) => group.skills.length > 0).map((group) => `<p>${group.name ? `<strong>${escape(group.name)}:</strong> ` : ""}${join(group.skills, ", ")}</p>`).join("");
  const position = (job: Resume["experience"][number]) => {
    const title = [job.role && escape(job.role), job.company && company(job.company)].filter(Boolean).join(", ");
    return entry(title, join([job.start, job.end], " - "), tech(job.tech) + list(job.bullets));
  };
  const certificate = (item: Resume["certifications"][number]) => {
    const name = item.url ? link(item.url, item.name || item.url) : escape(item.name);
    return `<li>${name}${item.date ? `, ${escape(item.date)}` : ""}</li>`;
  };
  const other = [
    resume.certifications.length > 0 ? `<h3>Certifications:</h3><ul>${resume.certifications.map(certificate).join("")}</ul>` : "",
    resume.languages.length > 0 ? `<p><strong>Languages:</strong> ${resume.languages.map((language) => escape(language.level ? `${language.name} (${language.level})` : language.name)).join(", ")}</p>` : "",
  ].join("");
  return page(`${resume.contact.name} - Resume`, theme, [
    header(resume.contact, resume.headline),
    section("About", resume.summary && `<p>${escape(resume.summary)}</p>`),
    section("Skills", groups && `<div class="groups">${groups}</div>`),
    section("Experience", resume.experience.map(position).join("")),
    section("Projects", resume.projects.map((project) => entry(escape(project.name), "", address(project.url) + tech(project.tech) + list(project.bullets))).join("")),
    section("Education", resume.education.map((school) => `<div class="entry"><p>${[strong(school.school), join([school.degree, join([school.start, school.end], " – ")], ", ")].filter(Boolean).join(" - ")}</p>${school.notes ? `<p>${escape(school.notes)}</p>` : ""}</div>`).join("")),
    other && `<section class="other"><h2>Other</h2>${other}</section>`,
  ].join(""));
}

export function letterHtml(letter: Letter, theme: Theme): string {
  const paragraphs = letter.body.split(/\n{2,}/).map((paragraph) => `<p>${escape(paragraph)}</p>`).join("");
  return page(`${letter.contact.name} - Cover letter`, theme, `${header(letter.contact, "")}<div class="letter"><p class="date">${escape(letter.date)}</p><p>${escape(letter.greeting)}</p>${paragraphs}<p>${escape(letter.closing)}\n${escape(letter.contact.name)}</p></div>`);
}
