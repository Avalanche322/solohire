import { beforeEach, describe, expect, it } from "vitest";

import { dayFrom, dayLabel, isDue, today } from "@/applications/status";
import { move, startFor, undoLast } from "@/applications/store";
import { db } from "@/db/client";
import { savePosting } from "@/sources/save";

const add = async () => (await savePosting("MANUAL", { externalId: "1", url: "", title: "Dev", company: "Acme", place: "", cities: [], remote: null, salary: null, description: "Go", complete: true, postedAt: null, expiresAt: null }, null)).id;
const history = async () => (await db.applicationEvent.findMany({ orderBy: { createdAt: "asc" } })).map((event) => event.status);

beforeEach(async () => { await db.job.deleteMany(); await db.posting.deleteMany(); });

describe("days", () => {
  const now = new Date(2026, 11, 16, 0, 30);
  it("follow this computer's calendar, not UTC", () => {
    expect(today(now)).toBe("2026-12-16");
    expect(dayLabel(dayFrom("2026-12-16")!, now)).toBe("Today");
    expect([dayLabel(dayFrom("2026-12-01")!, now), dayLabel(dayFrom("2025-12-01")!, now)]).toEqual(["1 Dec", "1 Dec 2025"]);
    expect(["2026-12-15", "2026-12-16", "2026-12-17"].map((day) => isDue(dayFrom(day), now))).toEqual([true, true, false]);
    expect(isDue(null, now)).toBe(false);
  });
  it("have to exist", () => {
    expect(["2026-02-30", "16.12.2026", "", "2026-13-01"].map(dayFrom)).toEqual([null, null, null, null]);
  });
});

describe("an application", () => {
  it("is one per posting, also when started twice at once, and saves the posting", async () => {
    const postingId = await add();
    const ids = await Promise.all([startFor(postingId), startFor(postingId)]);
    expect(new Set(ids).size).toBe(1);
    expect(await history()).toEqual(["DRAFT"]);
    expect((await db.posting.findFirstOrThrow()).status).toBe("SAVED");
  });

  it("goes from draft to offer, ignores a move to where it is, and can step back", async () => {
    const id = await startFor(await add());
    await move(id, "SENT", { on: dayFrom("2026-12-01")!, note: "By email" });
    await move(id, "SENT");
    await move(id, "INTERVIEW"); await move(id, "OFFER");
    expect(await history()).toEqual(["DRAFT", "SENT", "INTERVIEW", "OFFER"]);
    await undoLast(id);
    expect((await db.application.findFirstOrThrow()).status).toBe("INTERVIEW");
    for (let i = 0; i < 5; i++) await undoLast(id);
    expect(await history()).toEqual(["DRAFT"]);
    expect((await db.application.findFirstOrThrow()).status).toBe("DRAFT");
  });

  it("remembers which versions were sent", async () => {
    const postingId = await add();
    const id = await startFor(postingId);
    const document = await db.document.create({ data: { postingId, kind: "LETTER", versions: { create: { content: {}, origin: "WRITTEN", createdAt: new Date(0) } } } });
    const sent = await db.documentVersion.create({ data: { documentId: document.id, content: {}, origin: "EDITED" } });
    await move(id, "SENT");
    await db.documentVersion.create({ data: { documentId: document.id, content: {}, origin: "EDITED" } });
    expect(await db.applicationEvent.findFirst({ where: { status: "SENT" } })).toMatchObject({ versionIds: [sent.id] });
  });
});
