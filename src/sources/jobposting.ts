import { parse } from "node-html-parser";

import type { RawPosting, Salary } from "./types";
import { dateOf, htmlToText, whole } from "./text";

// schema.org JobPosting, the data job sites put in their pages for search engines.

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);
const string = (value: unknown) => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

export function jobPostingsIn(html: string): Json[] {
  const found: Json[] = [];
  const visit = (value: unknown, depth: number) => {
    if (depth > 5) return;
    for (const entry of list(value)) {
      const data = object(entry);
      if (list(data["@type"]).includes("JobPosting")) found.push(data);
      else for (const key of ["@graph", "itemListElement", "item"]) if (data[key]) visit(data[key], depth + 1);
    }
  };
  for (const script of parse(html).querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(script.rawText), 0);
    } catch {
      // A broken block; another may be fine.
    }
  }
  return found;
}

const PERIODS: Record<string, Salary["period"]> = { HOUR: "hour", DAY: "day", MONTH: "month", YEAR: "year" };

function salaryOf(value: unknown): Salary | null {
  const base = object(value);
  const amount = object(base.value);
  const period = PERIODS[string(amount.unitText).toUpperCase()];
  const min = whole(amount.minValue ?? amount.value);
  const max = whole(amount.maxValue ?? amount.value);
  const currency = string(base.currency).toUpperCase();
  return period && currency && (min || max) ? { min, max, currency, period } : null;
}

export function fromJobPosting(data: Json, externalId: string, url: string): RawPosting {
  const addresses = list(data.jobLocation).map((location) => object(object(location).address));
  const cities = [...new Set(addresses.map((address) => string(address.addressLocality)).filter(Boolean))];
  const countries = [...new Set(addresses.map((address) => string(address.addressCountry) || string(object(address.addressCountry).name)).filter(Boolean))];
  const description = htmlToText(string(data.description).replace(/\r?\n/g, "<br>"));
  return {
    externalId,
    url,
    title: string(data.title),
    company: string(object(data.hiringOrganization).name),
    place: [cities.join(", "), countries.join(", ")].filter(Boolean).join(", "),
    cities,
    remote: string(data.jobLocationType).toUpperCase() === "TELECOMMUTE" ? true : null,
    salary: salaryOf(data.baseSalary),
    description,
    complete: description.length >= 200,
    postedAt: dateOf(data.datePosted),
    expiresAt: dateOf(data.validThrough),
  };
}
