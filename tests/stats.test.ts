import { describe, expect, it } from "vitest";

import { buckets, countIn, funnel, periodStart, stuck, trace } from "@/applications/stats";
import { dayFrom } from "@/applications/status";
import type { ApplicationStatus } from "@/generated/prisma/enums";

const run = (...steps: [ApplicationStatus, string][]) => trace(steps.map(([status, day]) => ({ status, on: dayFrom(`2026-${day}`)! })));

describe("an application's way", () => {
  it("counts a skipped stage as passed and keeps the stage a rejection came at", () => {
    const entry = run(["DRAFT", "11-01"], ["SENT", "11-03"], ["INTERVIEW", "11-10"], ["REJECTED", "11-20"]);
    expect(entry).toMatchObject({ day: "2026-11-03", sent: true, reached: "INTERVIEW", status: "REJECTED", forward: ["2026-11-10"], rejected: ["2026-11-20"] });
    expect(funnel([entry]).map((stage) => stage.count)).toEqual([1, 1, 1, 0, 0]);
  });
  it("forgets a step that was moved back", () => {
    expect(run(["DRAFT", "11-01"], ["SENT", "11-02"], ["OFFER", "11-03"], ["SENT", "11-03"])).toMatchObject({ reached: "SENT", forward: [], day: "2026-11-02" });
    expect(run(["DRAFT", "11-01"], ["SENT", "11-02"], ["DRAFT", "11-02"], ["SENT", "11-20"])).toMatchObject({ day: "2026-11-20" });
    expect(run(["SENT", "11-02"], ["REJECTED", "11-03"], ["SCREENING", "11-04"])).toMatchObject({ rejected: [], status: "SCREENING" });
  });
});

it("finds where most stand still, leaving out finished ones", () => {
  const { rows, most } = stuck([run(["SENT", "12-01"]), run(["SENT", "12-11"]), run(["SENT", "12-01"], ["INTERVIEW", "12-10"]), run(["SENT", "12-01"], ["REJECTED", "12-05"]), run(["SENT", "12-01"], ["ACCEPTED", "12-05"])], "2026-12-16");
  expect(most).toEqual({ status: "SENT", waiting: 2, days: 10, rejected: 1 });
  expect(rows.reduce((sum, row) => sum + row.waiting, 0)).toBe(3);
  expect(stuck([], "2026-12-16").most).toBeNull();
});

describe("periods", () => {
  const now = new Date(2026, 11, 16, 0, 10);
  it("include today", () => {
    expect([periodStart("7", now), periodStart("30", now), periodStart("all", now)]).toEqual(["2026-12-10", "2026-11-17", null]);
  });
  it("split into days, weeks from Monday or months, without gaps or overlap", () => {
    expect(buckets("2026-12-10", "2026-12-16")).toMatchObject({ unit: "day", list: { length: 7 } });
    const weeks = buckets("2026-11-17", "2026-12-16");
    expect(weeks.list).toEqual([{ from: "2026-11-17", to: "2026-11-22" }, { from: "2026-11-23", to: "2026-11-29" }, { from: "2026-11-30", to: "2026-12-06" }, { from: "2026-12-07", to: "2026-12-13" }, { from: "2026-12-14", to: "2026-12-16" }]);
    expect(buckets("2025-12-31", "2026-12-16").list.slice(0, 3)).toEqual([{ from: "2025-12-31", to: "2025-12-31" }, { from: "2026-01-01", to: "2026-01-31" }, { from: "2026-02-01", to: "2026-02-28" }]);
    expect(countIn(weeks.list, ["2026-11-17", "2026-11-22", "2026-12-16", "2026-10-01"])).toEqual([2, 0, 0, 0, 1]);
  });
});
