import type { ApplicationStatus } from "@/generated/prisma/enums";

import { dayFrom, dayOf, STATUSES } from "./status";

// Numbers for the overview. Days are YYYY-MM-DD. An application belongs to the
// period it was sent in (a draft: started in), and every figure follows from that.

export const PERIODS = [["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["all", "All time"]] as const;
export type Period = (typeof PERIODS)[number][0];

export const FUNNEL = ["SENT", "SCREENING", "INTERVIEW", "OFFER", "ACCEPTED"] as const;
export const WAITING = ["DRAFT", "SENT", "SCREENING", "INTERVIEW", "OFFER"] as const;

const rank = (status: ApplicationStatus) => STATUSES.indexOf(status);
const DAY = 86_400_000;
const plus = (day: string, days: number) => dayOf(new Date(dayFrom(day)!.getTime() + days * DAY));
const between = (from: string, to: string) => Math.max(0, Math.round((dayFrom(to)!.getTime() - dayFrom(from)!.getTime()) / DAY));

/** The first day of a period that ends today, or null for all time. */
export function periodStart(period: Period, now = new Date()): string | null {
  if (period === "all") return null;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - Number(period) + 1);
  return dayOf(new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())));
}

export type Event = { status: ApplicationStatus; on: Date };
type Step = { status: ApplicationStatus; on: string };

/**
 * What an application went through, from its history, oldest event first.
 * Moving back takes back the stages after it, so a slip on the board doesn't count.
 */
export function trace(events: Event[]) {
  let steps: Step[] = [];
  for (const event of events) {
    steps = steps.filter((step) => step.status !== "REJECTED" && rank(step.status) <= rank(event.status));
    if (!steps.some((step) => step.status === event.status)) steps.push({ status: event.status, on: dayOf(event.on) });
  }
  const stages = steps.filter((step) => step.status !== "REJECTED");
  const sent = stages.find((step) => step.status !== "DRAFT");
  const last = events.at(-1)!;
  return {
    status: last.status,
    /** The furthest stage, also after a rejection. */
    reached: stages.at(-1)?.status ?? "DRAFT",
    /** The day it belongs to. */
    day: sent?.on ?? dayOf(events[0].on),
    sent: sent !== undefined,
    since: dayOf(last.on),
    forward: stages.filter((step) => rank(step.status) > rank("SENT")).map((step) => step.on),
    rejected: steps.filter((step) => step.status === "REJECTED").map((step) => step.on),
  };
}
export type Trace = ReturnType<typeof trace>;

/** How many of the sent applications got to each stage or past it. */
export function funnel(traces: Trace[]) {
  const sent = traces.filter((entry) => entry.sent);
  return FUNNEL.map((status) => {
    const count = sent.filter((entry) => rank(entry.reached) >= rank(status)).length;
    return { status, count, share: sent.length === 0 ? 0 : Math.round((count / sent.length) * 100) };
  });
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Where applications stand still now, and where the rejected ones ended. */
export function stuck(traces: Trace[], now: string) {
  const rows = WAITING.map((status) => {
    const days = traces.filter((entry) => entry.status === status).map((entry) => between(entry.since, now));
    return { status, waiting: days.length, days: days.length === 0 ? null : median(days), rejected: traces.filter((entry) => entry.status === "REJECTED" && entry.reached === status).length };
  });
  const most = rows.filter((row) => row.waiting > 0).sort((a, b) => b.waiting - a.waiting || b.days! - a.days!).at(0) ?? null;
  return { rows, most };
}

export const waitedDays = (entry: Trace, now: string) => between(entry.since, now);
export const isWaiting = (entry: Trace) => (WAITING as readonly string[]).includes(entry.status);

export type Bucket = { from: string; to: string };
const MONDAY = (day: string) => plus(day, -((dayFrom(day)!.getUTCDay() + 6) % 7));

/** Days for a week, then weeks from Monday; months once there would be more than 27 weeks. */
export function buckets(from: string, to: string): { unit: "day" | "week" | "month"; list: Bucket[] } {
  const length = between(from, to) + 1;
  const unit = length <= 7 ? "day" : length <= 27 * 7 ? "week" : "month";
  const list: Bucket[] = [];
  for (let start = from; start <= to; ) {
    const next = unit === "day" ? plus(start, 1) : unit === "week" ? plus(MONDAY(start), 7) : `${plus(`${start.slice(0, 7)}-28`, 4).slice(0, 7)}-01`;
    const end = plus(next, -1);
    list.push({ from: start, to: end > to ? to : end });
    start = next;
  }
  return { unit, list };
}

export const countIn = (list: Bucket[], days: string[]) => list.map((bucket) => days.filter((day) => day >= bucket.from && day <= bucket.to).length);
