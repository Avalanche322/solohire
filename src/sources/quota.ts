import "server-only";

import { z } from "zod";

import { dayText } from "@/postings/format";

import { getText } from "./fetch";
import { KEY_NAMES, type Searchable } from "./labels";
import { sourceReady } from "./ready";
import { SourceError } from "./types";

// What is left of the paid services' plans, as they count it themselves: other uses of
// the same account are in it too. Asking is free.

export type Quota = { left: string; limit: string; /** From 0 to 1. */ share: number; note: string };

const POSTING_USD = 0.005;
const share = (left: number, limit: number) => (limit > 0 ? Math.min(1, left / limit) : 0);

const apifySchema = z.object({ data: z.object({
  monthlyUsageCycle: z.object({ endAt: z.coerce.date() }),
  limits: z.object({ maxMonthlyUsageUsd: z.number() }),
  current: z.object({ monthlyUsageUsd: z.number() }),
}) });

export function apifyQuota(answer: unknown): Quota {
  const { monthlyUsageCycle, limits: { maxMonthlyUsageUsd: limit }, current } = apifySchema.parse(answer).data;
  const left = Math.max(0, limit - current.monthlyUsageUsd);
  // The month ends a millisecond before the next one starts.
  const renews = new Date(monthlyUsageCycle.endAt.getTime() + 1);
  return { left: `$${left.toFixed(2)}`, limit: `$${limit}`, share: share(left, limit), note: `about ${Math.floor(left / POSTING_USD / 10) * 10} postings, renews ${dayText(renews)}` };
}

const theirstackSchema = z.object({ api_credits: z.number(), used_api_credits: z.number(), earliest_expiration: z.coerce.date().nullish() });

export function theirstackQuota(answer: unknown): Quota {
  const { api_credits: limit, used_api_credits: used, earliest_expiration: until } = theirstackSchema.parse(answer);
  const left = Math.max(0, limit - used);
  return { left: String(left), limit: String(limit), share: share(left, limit), note: `one credit a posting${until ? `, valid until ${dayText(until)}` : ""}` };
}

const SERVICES = [
  { source: "LINKEDIN", service: "Apify", address: "https://api.apify.com/v2/users/me/limits", read: apifyQuota },
  { source: "INDEED", service: "TheirStack", address: "https://api.theirstack.com/v0/billing/credit-balance", read: theirstackQuota },
] as const satisfies { source: Searchable; service: string; address: string; read: (answer: unknown) => Quota }[];

/** One entry for each service with a key; a service that doesn't answer says why instead. */
export function loadQuotas(): Promise<{ source: Searchable; service: string; quota: Quota | null; error: string }[]> {
  return Promise.all(SERVICES.filter(({ source }) => sourceReady(source)).map(async ({ source, service, address, read }) => {
    try {
      const text = await getText(address, { hosts: [new URL(address).hostname], headers: { authorization: `Bearer ${process.env[KEY_NAMES[source]!]}` }, robots: false, keepMs: 60_000, timeoutMs: 10_000 });
      return { source, service, quota: read(JSON.parse(text)), error: "" };
    } catch (error) {
      return { source, service, quota: null, error: error instanceof SourceError ? error.message : `${service} answered in a way the app doesn’t know.` };
    }
  }));
}
