import type { ApplicationStatus } from "@/generated/prisma/enums";

export const STATUSES = ["DRAFT", "SENT", "SCREENING", "INTERVIEW", "OFFER", "ACCEPTED", "REJECTED"] as const satisfies readonly ApplicationStatus[];
export const STATUS_LABELS: Record<ApplicationStatus, string> = { DRAFT: "Draft", SENT: "Sent", SCREENING: "Screening", INTERVIEW: "Interview", OFFER: "Offer", ACCEPTED: "Accepted", REJECTED: "Rejected" };

// Days are kept without a time, as YYYY-MM-DD in forms and as midnight UTC in the database.

/** Today on this computer, as YYYY-MM-DD. */
export function today(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const dayOf = (date: Date) => date.toISOString().slice(0, 10);

export function dayFrom(text: string): Date | null {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : null;
  return date && !Number.isNaN(date.getTime()) && dayOf(date) === text ? date : null;
}

export const isDue = (remindOn: Date | null, now = new Date()) => remindOn !== null && dayOf(remindOn) <= today(now);

export function dayLabel(date: Date, now = new Date()): string {
  const day = dayOf(date);
  if (day === today(now)) return "Today";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(day.slice(0, 4) === today(now).slice(0, 4) ? {} : { year: "numeric" }) });
}

/** "Today", "Yesterday", "5 days ago"; the day itself after a month. */
export function agoLabel(date: Date, now = new Date()): string {
  const days = Math.round((Date.parse(today(now)) - Date.parse(dayOf(date))) / 86_400_000);
  if (days < 0 || days > 30) return dayLabel(date, now);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
}
