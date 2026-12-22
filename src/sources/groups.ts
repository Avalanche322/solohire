import "server-only";

import { db } from "@/db/client";
import type { Prisma } from "@/generated/prisma/client";
import type { PostingStatus } from "@/generated/prisma/enums";

import { sameWords, wordsOf } from "./dedupe";

// A company's postings of one job make a group: the list shows and counts them as one,
// and what the user decides about one goes for all. Anything doubtful stays apart.

/** Held while postings change, so that two writers never work from the same old text. */
export const lockPostings = (tx: Prisma.TransactionClient) => tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;

/** How alike two texts have to be: under one title a few words may differ, such as the city's name. */
const ONE_TITLE = 0.8;
const OTHER_TITLE = 0.95;

type Text = { titleKey: string; words: Set<string> | null };
type Member = Text & { status: PostingStatus };

const textOf = ({ titleKey, description, complete }: { titleKey: string; description: string; complete: boolean }): Text => ({ titleKey, words: complete && description.trim() ? wordsOf(description) : null });

const alike = (a: Text, b: Text) => a.words !== null && b.words !== null && sameWords(a.words, b.words, a.titleKey === b.titleKey ? ONE_TITLE : OTHER_TITLE);

/**
 * Whether two groups are one job. Texts decide when both have one. Until then the title does, but only
 * among postings not decided on yet: a job is never saved or dismissed by its title alone.
 */
function oneJob(a: Member[], b: Member[]): boolean {
  if (a.some((one) => b.some((other) => alike(one, other)))) return true;
  if (a.some((one) => one.words) && b.some((other) => other.words)) return false;
  return [...a, ...b].every((one) => one.status === "INBOX") && a.some((one) => b.some((other) => one.titleKey === other.titleKey));
}

type Kept = { id: string; groupKey: string };
type New = { companyKey: string; titleKey: string; description: string; complete: boolean };

/** The group a new posting belongs to, or one whose text has just been read (`kept`). Null when it's a job of its own; without a company it always is. */
export async function groupFor(tx: Prisma.TransactionClient, posting: New, kept?: Kept): Promise<string | null> {
  if (!posting.companyKey) return null;
  const rows = await tx.posting.findMany({ where: { companyKey: posting.companyKey, ...(kept && { id: { not: kept.id } }) }, orderBy: { createdAt: "asc" }, select: { groupKey: true, titleKey: true, description: true, complete: true, status: true } });
  const groups = Map.groupBy(rows.map((row) => ({ groupKey: row.groupKey, status: row.status, ...textOf(row) })), (row) => row.groupKey);
  const own = [{ ...textOf(posting), status: "INBOX" as const }];
  // The same text says more than the same title.
  for (const [key, members] of groups) if (members.some((member) => alike(own[0], member))) return key;
  const mine = kept && groups.get(kept.groupKey);
  if (mine && !mine.some((member) => member.words)) return kept.groupKey;
  for (const [key, members] of groups) if (oneJob(own, members)) return key;
  return null;
}

/** Makes a group's postings share what was decided about any of them. Saved wins over dismissed, so nothing wanted is lost. */
export async function settle(tx: Prisma.TransactionClient, groupKey: string): Promise<void> {
  const rows = await tx.posting.findMany({ where: { groupKey }, select: { status: true, seenAt: true, keepAnyway: true, application: { select: { id: true } } } });
  const statuses = new Set(rows.map((row) => row.status));
  if (statuses.size > 1) {
    const status = statuses.has("SAVED") || rows.some((row) => row.application) ? "SAVED" : "DISMISSED";
    await tx.posting.updateMany({ where: { groupKey, status: { not: status } }, data: { status } });
  }
  if (rows.some((row) => row.seenAt) && rows.some((row) => !row.seenAt)) await tx.posting.updateMany({ where: { groupKey, seenAt: null }, data: { seenAt: new Date() } });
  if (rows.some((row) => row.keepAnyway) && rows.some((row) => !row.keepAnyway)) await tx.posting.updateMany({ where: { groupKey }, data: { keepAnyway: true } });
}

/** Groups what was saved before by today's rules and settles every group; returns how many postings joined another's. */
export async function groupAll(): Promise<number> {
  return db.$transaction(async (tx) => {
    await lockPostings(tx);
    const rows = await tx.posting.findMany({ where: { companyKey: { not: "" } }, orderBy: { createdAt: "asc" }, select: { companyKey: true, groupKey: true, titleKey: true, description: true, complete: true, status: true } });
    let joined = 0;
    for (const company of Map.groupBy(rows, (row) => row.companyKey).values()) {
      const groups = [...Map.groupBy(company.map((row) => ({ groupKey: row.groupKey, status: row.status, ...textOf(row) })), (row) => row.groupKey)].map(([key, members]) => ({ key, members }));
      for (let at = 1; at < groups.length; ) {
        const { key, members } = groups[at];
        const before = groups.slice(0, at);
        const home = before.find((group) => group.members.some((one) => members.some((other) => alike(one, other)))) ?? before.find((group) => oneJob(group.members, members));
        if (!home) { at++; continue; }
        await tx.posting.updateMany({ where: { groupKey: key }, data: { groupKey: home.key } });
        joined += members.length;
        home.members.push(...members);
        groups.splice(at, 1);
        // The grown group may now fit one that was passed over.
        at = 1;
      }
    }
    const uneven = await tx.$queryRaw<{ groupKey: string }[]>`
      SELECT "groupKey" FROM postings GROUP BY "groupKey"
      HAVING count(DISTINCT status) > 1 OR count(DISTINCT "keepAnyway") > 1 OR (count("seenAt") > 0 AND count("seenAt") < count(*))`;
    for (const { groupKey } of uneven) await settle(tx, groupKey);
    return joined;
  }, { timeout: 60_000, maxWait: 30_000 });
}
