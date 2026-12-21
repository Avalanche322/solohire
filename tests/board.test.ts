import { expect, it } from "vitest";

import { isShown, matchText, summary } from "@/applications/board";
import { agoLabel, dayFrom } from "@/applications/status";

it("sums the board up, leaving out what there is none of", () => {
  expect(summary(["DRAFT", "DRAFT", "SENT", "SCREENING", "INTERVIEW", "REJECTED"])).toBe("6 applications: 2 drafts, 1 waiting to hear back, 2 in conversation, 1 rejected.");
  expect(summary(["OFFER"])).toBe("1 application: 1 offer.");
});

it("splits statuses into in progress and closed", () => {
  expect((["OFFER", "ACCEPTED", "REJECTED"] as const).map((status) => [isShown(status, "all"), isShown(status, "open"), isShown(status, "closed")])).toEqual([[true, true, false], [true, false, true], [true, false, true]]);
});

it("counts only confirmed points that fully match", () => {
  const line = (verdict: string, confirmed = true) => ({ text: "Go", kind: "must", confirmed, verdict, reason: "", evidence: [] });
  expect(matchText([line("yes"), line("partial"), line("no"), line("yes", false)])).toBe("1/3 match");
  expect(matchText(null)).toBe("");
});

it("says how long ago a day was", () => {
  const now = new Date(2026, 11, 18, 0, 30);
  expect(["2026-12-18", "2026-12-17", "2026-12-13", "2026-11-18", "2026-11-17", "2026-12-20"].map((day) => agoLabel(dayFrom(day)!, now))).toEqual(["Today", "Yesterday", "5 days ago", "30 days ago", "17 Nov", "20 Dec"]);
});
