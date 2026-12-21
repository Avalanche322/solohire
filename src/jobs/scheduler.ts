import "server-only";

import { loadSettings } from "@/ai/settings";
import { db } from "@/db/client";
import { pumpAll } from "@/jobs/queue";
import { collectSoon } from "@/sources/collect";
import { sourceReady } from "@/sources/ready";

import { isDue } from "./due";

// Looks once a minute for searches whose sources are due. Runs missed while the
// computer slept or the app was closed are due at once.

const store = globalThis as unknown as { jobdeskScheduler?: ReturnType<typeof setInterval> };

export async function queueDue(now = new Date()): Promise<number> {
  let queued = 0;
  const { linkedinHour } = await loadSettings();
  for (const search of await db.savedSearch.findMany({ where: { enabled: true } })) {
    for (const source of search.sources) {
      if (source === "MANUAL" || !sourceReady(source)) continue;
      const last = await db.sourceRun.findFirst({ where: { searchId: search.id, source }, orderBy: { startedAt: "desc" } });
      if (!isDue(source, last, now, linkedinHour)) continue;
      await collectSoon(search.id, source);
      queued++;
    }
  }
  return queued;
}

export function startScheduler(): void {
  clearInterval(store.jobdeskScheduler);
  const tick = () => void Promise.all([queueDue(), pumpAll()]).catch((error: unknown) => console.error("[schedule]", error instanceof Error ? error.message : error));
  store.jobdeskScheduler = setInterval(tick, 60_000);
  tick();
}
