import { EVERY_MS, PAID } from "@/sources/labels";

const HOUR = 3_600_000;

type LastRun = { startedAt: Date; ok: boolean | null } | null;

/** The latest time the paid sources were due: today at the hour if that has passed, else yesterday. */
export function dailySlot(now: Date, hour: number): Date {
  const slot = new Date(now);
  slot.setHours(hour, 0, 0, 0);
  if (slot > now) slot.setDate(slot.getDate() - 1);
  return slot;
}

/**
 * Whether a source should be read now. A failed run is tried again sooner, except
 * the paid ones, read once a day at `hour` whatever the last run did.
 */
export function isDue(source: keyof typeof EVERY_MS, last: LastRun, now: Date, hour = 9): boolean {
  if (!last) return true;
  if (last.ok === null) return false;
  if (PAID.includes(source)) return last.startedAt < dailySlot(now, hour);
  const wait = last.ok ? EVERY_MS[source] : HOUR;
  return now.getTime() - last.startedAt.getTime() >= wait;
}
