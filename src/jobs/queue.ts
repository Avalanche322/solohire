import "server-only";

import type { z } from "zod";

import { db } from "@/db/client";
import { Prisma } from "@/generated/prisma/client";

// Background jobs in this process, kept in the `jobs` table so a reloaded page
// can follow them. A lane runs one job at a time unless LIMITS says more; lanes run
// side by side. An error with a `retryAt` date makes its whole lane wait until then.

const LIMITS: Record<string, number> = { "ai:claude": 2 };

export type JobDefinition<P, R> = {
  type: string;
  payload: z.ZodType<P>;
  run: (payload: P) => Promise<R>;
};

type State = { definitions: Map<string, JobDefinition<unknown, unknown>>; running: Map<string, number> };
const store = globalThis as unknown as { jobdeskQueue?: State };
const state = (store.jobdeskQueue ??= { definitions: new Map(), running: new Map() });

export function defineJob<P, R>(definition: JobDefinition<P, R>): JobDefinition<P, R> {
  state.definitions.set(definition.type, definition as JobDefinition<unknown, unknown>);
  return definition;
}

/** Queues a job, unless one with the same key is waiting or running; returns its id. */
export async function enqueue<P>(definition: JobDefinition<P, unknown>, payload: P, { lane, key }: { lane: string; key?: string }): Promise<string> {
  const id = await db.$transaction(async (tx) => {
    if (key) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      const same = await tx.job.findFirst({ where: { key, status: { in: ["QUEUED", "RUNNING"] } }, select: { id: true } });
      if (same) return same.id;
    }
    return (await tx.job.create({ data: { type: definition.type, lane, key, payload: payload as Prisma.InputJsonValue } })).id;
  });
  void pump(lane);
  return id;
}

const ready = () => ({ status: "QUEUED" as const, OR: [{ notBefore: null }, { notBefore: { lte: new Date() } }] });

/** Starts every lane with a job that may run now. */
export async function pumpAll(): Promise<void> {
  const lanes = await db.job.groupBy({ by: ["lane"], where: ready() });
  for (const { lane } of lanes) for (let i = 0; i < (LIMITS[lane] ?? 1); i++) void pump(lane);
}

/** Runs a lane's waiting jobs, oldest first, until there are none. */
export async function pump(lane: string): Promise<void> {
  const running = state.running.get(lane) ?? 0;
  if (running >= (LIMITS[lane] ?? 1)) return;
  state.running.set(lane, running + 1);
  try {
    for (;;) {
      const next = await db.job.findFirst({ where: { lane, ...ready() }, orderBy: { createdAt: "asc" } });
      if (!next) break;
      const claimed = await db.job.updateMany({ where: { id: next.id, status: "QUEUED" }, data: { status: "RUNNING", startedAt: new Date(), notBefore: null, error: null } });
      if (claimed.count === 0) continue;
      await runOne(next.id, next.type, next.payload, lane);
    }
  } catch (error) {
    console.error("[jobs]", error instanceof Error ? error.message : error);
  } finally {
    state.running.set(lane, (state.running.get(lane) ?? 1) - 1);
  }
}

async function runOne(id: string, type: string, payload: unknown, lane: string): Promise<void> {
  try {
    const definition = state.definitions.get(type);
    if (!definition) throw new Error(`There is no job called ${type}.`);
    const result = await definition.run(definition.payload.parse(payload));
    await db.job.updateMany({ where: { id }, data: { status: "DONE", finishedAt: new Date(), result: (result ?? Prisma.DbNull) as Prisma.InputJsonValue } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong.";
    const retryAt = (error as { retryAt?: unknown } | null)?.retryAt;
    if (retryAt instanceof Date) {
      await db.job.updateMany({ where: { id }, data: { status: "QUEUED", startedAt: null } });
      await db.job.updateMany({ where: { lane, status: "QUEUED" }, data: { notBefore: retryAt, error: message } });
      return;
    }
    await db.job.updateMany({ where: { id }, data: { status: "FAILED", finishedAt: new Date(), error: shortError(message) } });
  }
}

/** A long error kept short. Prisma puts the reason last, after the whole query, so the end is kept as well as the start. */
export function shortError(message: string, size = 1000): string {
  if (message.length <= size) return message;
  const head = Math.floor(size * 0.3);
  return `${message.slice(0, head).trimEnd()}\n…\n${message.slice(message.length - (size - head)).trimStart()}`;
}

/** At start: what was running can't finish, and what was waiting goes on. */
export async function recoverJobs(): Promise<void> {
  const interrupted = { finishedAt: new Date(), error: "The app restarted before this finished." };
  await db.job.updateMany({ where: { status: "RUNNING" }, data: { ...interrupted, status: "FAILED" } });
  await db.sourceRun.updateMany({ where: { finishedAt: null }, data: { ...interrupted, ok: false } });
  await db.job.deleteMany({ where: { type: { in: ["collect", "read-posting", "match-posting", "write-document", "revise-document"] }, status: { in: ["DONE", "FAILED"] }, createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } });
  await pumpAll();
}
