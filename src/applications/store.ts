import "server-only";

import { db } from "@/db/client";
import type { Prisma } from "@/generated/prisma/client";
import type { ApplicationStatus } from "@/generated/prisma/enums";

import { dayFrom, today } from "./status";

const now = () => dayFrom(today())!;

/** One per posting: a second start gives the first one back. The job's other postings are saved with it, so they leave the inbox. */
export async function startFor(postingId: string): Promise<string> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`application:${postingId}`}))`;
    const known = await tx.application.findUnique({ where: { postingId }, select: { id: true } });
    if (known) return known.id;
    const { groupKey } = await tx.posting.findUniqueOrThrow({ where: { id: postingId }, select: { groupKey: true } });
    await tx.posting.updateMany({ where: { groupKey }, data: { status: "SAVED", seenAt: new Date() } });
    return (await tx.application.create({ data: { postingId, events: { create: { status: "DRAFT", on: now() } } } })).id;
  });
}

const lock = (tx: Prisma.TransactionClient, id: string) => tx.$executeRaw`SELECT 1 FROM applications WHERE id = ${id} FOR UPDATE`;

/** Moves an application on (or back) and writes it into the history. */
export async function move(id: string, status: ApplicationStatus, { on = now(), note = "" }: { on?: Date; note?: string } = {}): Promise<void> {
  await db.$transaction(async (tx) => {
    await lock(tx, id);
    const application = await tx.application.findUnique({ where: { id }, include: { posting: { select: { documents: { select: { versions: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true } } } } } } } });
    if (!application || application.status === status) return;
    const versionIds = status === "SENT" ? application.posting.documents.flatMap((document) => document.versions.map((version) => version.id)) : [];
    await tx.applicationEvent.create({ data: { applicationId: id, status, on, note, versionIds } });
    await tx.application.update({ where: { id }, data: { status } });
  });
}

/** Takes back the last step, for a move made by mistake. The first one stays. */
export async function undoLast(id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await lock(tx, id);
    const [last, before] = await tx.applicationEvent.findMany({ where: { applicationId: id }, orderBy: { createdAt: "desc" }, take: 2 });
    if (!last || !before) return;
    await tx.applicationEvent.delete({ where: { id: last.id } });
    await tx.application.update({ where: { id }, data: { status: before.status } });
  });
}
