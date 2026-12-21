import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";

// One client per process; kept on globalThis so hot reloads don't leak connections.
const store = globalThis as unknown as { jobdeskDb?: PrismaClient };

export const db = (store.jobdeskDb ??= new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
}));
