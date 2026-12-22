import "server-only";

import { z } from "zod";

import { db } from "@/db/client";
import { contentOf } from "@/documents/load";
import { changeLetter, changeResume, jobNumbers, letterChangesSchema, resumeChangesSchema, type Letter, type LetterChanges, type Resume, type ResumeChanges } from "@/domain/document";
import { loadProfile } from "@/domain/load-profile";
import type { ProfileData } from "@/domain/profile";
import { defineJob, enqueue } from "@/jobs/queue";

import { AI_LANE, modelSchema } from "./models";
import type { AiProvider } from "./provider";
import { loadSettings, providerFor } from "./settings";
import { HONEST, TECH_ONCE, request, type ForPosting } from "./write";

// Changing a document on the user's request in its chat, from the profile's facts only.

/** How much of the talk before the newest request is sent along. */
const TALK = 10;

const COMMON = `The last message in <chat> is the request to answer; the ones before it give it context. Do what it asks and nothing more: every part it doesn't touch is null, which keeps it word for word.
If it asks for something the profile doesn't show, don't write it. Say in "reply" that it isn't in the profile and can be added there first. If it only asks a question, answer it and leave every part null.
"reply" is in the language of the request, addresses the candidate as "you", and claims only changes you made.`;

const RESUME = `You change a candidate's resume, tailored to a job posting, as the candidate asks.
- "headline": the profile's headline, or a job title the candidate has held. Nothing added to it.
- "summary": without "I". State years of experience only if the profile does.
- "experience": only the jobs whose points change, by their number in the profile, each with all the points it should have, kept ones copied as they are. "from" lists the numbers in square brackets of the facts a point uses, always from the same job. Start a point with a verb, at most 30 words, at most 6 points a job. A job always keeps at least 1 point: if asked to remove them all or the job itself, say in "reply" that every job needs one.
- "roles": job titles as this resume shows them, by the job's number in the profile. Change them only when the candidate asks about job titles. A title the candidate gives goes in word for word. When asked to fit titles to the posting, use the posting's usual wording for the work that job's own facts show, such as "Full Stack Developer" for a "Software Engineer" whose facts are about both sides; keep the level and kind of role (no added "Senior" or "Lead"), and leave a title alone when the facts don't support another. In "reply", give each old and new title. This is the one part where a title may differ from the profile.
- "projects": when they change, every project the resume should show, with points written the same way.
- "skills": when they change, numbers of every skill the resume should show, the most relevant first.
- A job's dates and the languages can't be changed here: if asked, say that they are changed by hand under Edit.
- Employers, education, certificates and contact details come from the profile and can't be changed here; say so if asked.
${COMMON}
${HONEST}`;

const LETTER = `You change the body of a candidate's cover letter for a job posting, as the candidate asks. It's in the first person.
- "paragraphs": when anything changes, the whole body, with the paragraphs that stay copied as they are.
- About the company, say only what the posting says.
- State a start date, availability, salary, relocation or working hours only in the words the candidate gives in the chat.
- Leave out the greeting, the sign-off and the candidate's name: they are changed by hand.
${COMMON}
${HONEST}`;

${TECH_ONCE} This holds for the points you write; ones the request doesn't touch stay as they are.
type Message = { role: "USER" | "CLAUDE"; text: string };

/** Without the contact details: a model doesn't need them. */
function currentText(resume: Resume, profile: ProfileData): string {
  const list = (entries: string[]) => entries.map((entry) => `- ${entry}`);
  const numbers = jobNumbers(profile, resume.experience);
  return [
    `Headline: ${resume.headline}`, `Summary: ${resume.summary}`,
    ...resume.experience.flatMap((job, at) => [`${numbers[at] < 0 ? "" : `Job ${numbers[at] + 1}: `}${job.role}, ${job.company}, ${job.start} – ${job.end}:`, ...list(job.bullets)]),
    ...resume.projects.flatMap((project) => [`Project ${project.name}:`, ...list(project.bullets)]),
    ...resume.skills.map((group) => `Skills${group.name ? `, ${group.name}` : ""}: ${group.skills.join(", ")}`),
  ].join("\n");
}

function asked(system: string, posting: ForPosting, profile: ProfileData, current: string, messages: Message[]) {
  const base = request(system, posting, profile);
  const chat = messages.map((message) => `${message.role === "USER" ? "Candidate" : "You"}: ${message.text}`).join("\n\n");
  return { ...base, prompt: `${base.prompt}\n\n<document>\n${current}\n</document>\n\n<chat>\n${chat}\n</chat>` };
}

export const askResume = (ai: AiProvider, posting: ForPosting, profile: ProfileData, resume: Resume, messages: Message[]): Promise<ResumeChanges> =>
  ai.completeJson({ ...asked(RESUME, posting, profile, currentText(resume, profile), messages), schema: resumeChangesSchema });

export const askLetter = (ai: AiProvider, posting: ForPosting, profile: ProfileData, letter: Letter, messages: Message[]): Promise<LetterChanges> =>
  ai.completeJson({ ...asked(LETTER, posting, profile, letter.body, messages), schema: letterChangesSchema });

const newest = async (documentId: string) => db.documentVersion.findFirst({ where: { documentId }, orderBy: { createdAt: "desc" } });

export const reviseDocumentJob = defineJob({
  type: "revise-document",
  payload: z.object({ documentId: z.string(), model: modelSchema }),
  async run({ documentId, model }) {
    const [document, profile, version] = await Promise.all([
      db.document.findUnique({ where: { id: documentId }, include: { posting: true, messages: { orderBy: { createdAt: "desc" }, take: TALK + 1 } } }),
      loadProfile(), newest(documentId),
    ]);
    const messages = document?.messages.toReversed() ?? [];
    if (!document || !version || messages.at(-1)?.role !== "USER") return null;

    const ai = providerFor(model);
    const before = contentOf(document.kind, version.content);
    const changes = before.kind === "RESUME" ? await askResume(ai, document.posting, profile, before.content, messages) : await askLetter(ai, document.posting, profile, before.content, messages);

    // A version saved in the meantime is the one to change.
    const current = contentOf(document.kind, ((await newest(documentId)) ?? version).content);
    let dropped = 0;
    let content: Resume | Letter;
    if (current.kind === "RESUME") {
      const changed = changeResume(profile, current.content, changes as ResumeChanges);
      content = changed.resume;
      dropped = changed.dropped;
    } else content = changeLetter(current.content, changes as LetterChanges);

    const note = dropped > 0 ? `\n\n${dropped === 1 ? "One point was" : `${dropped} points were`} left out, because your profile doesn’t show ${dropped === 1 ? "it" : "them"}.` : "";
    await db.$transaction(async (tx) => {
      const made = JSON.stringify(content) === JSON.stringify(current.content) ? null : await tx.documentVersion.create({ data: { documentId, content, origin: "CHAT" } });
      await tx.documentMessage.create({ data: { documentId, role: "CLAUDE", text: `${changes.reply.trim() || "Done."}${note}`, versionId: made?.id } });
    });
    return null;
  },
});

export const reviseKey = (documentId: string) => `revise:${documentId}`;

export async function reviseSoon(documentId: string): Promise<void> {
  await enqueue(reviseDocumentJob, { documentId, model: (await loadSettings()).writing }, { lane: AI_LANE, key: reviseKey(documentId) });
}
