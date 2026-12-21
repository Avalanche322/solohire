import { afterEach, describe, expect, it, vi } from "vitest";

import { apifyQuota, loadQuotas, theirstackQuota } from "@/sources/quota";

const apify = (used: number) => ({ data: { monthlyUsageCycle: { endAt: "2027-01-19T23:59:59.999Z" }, limits: { maxMonthlyUsageUsd: 5 }, current: { monthlyUsageUsd: used } } });

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("what is left of the paid plans", () => {
  it("reads both services' own counts", () => {
    expect(apifyQuota(apify(0.27))).toMatchObject({ left: "$4.73", limit: "$5", note: expect.stringMatching(/^about 940 postings, renews .*20/) });
    expect(theirstackQuota({ api_credits: 350, used_api_credits: 29, earliest_expiration: "2027-01-17T12:34:33Z" })).toMatchObject({ left: "321", limit: "350", note: expect.stringContaining("17") });
  });
  it("never goes below nothing", () => {
    expect(apifyQuota(apify(5.4))).toMatchObject({ left: "$0.00", share: 0 });
    expect(theirstackQuota({ api_credits: 0, used_api_credits: 0, earliest_expiration: null })).toMatchObject({ left: "0", share: 0, note: "one credit a posting" });
  });
  it("asks only services with a key, and one's refusal doesn't hide the other", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => url.hostname === "api.apify.com" ? Response.json(apify(1)) : Response.json({ message: "Bad key" }, { status: 401 })));
    expect(await loadQuotas()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv("APIFY_TOKEN", "a");
    vi.stubEnv("THEIRSTACK_API_KEY", "b");
    expect(await loadQuotas()).toMatchObject([{ service: "Apify", quota: { left: "$4.00" }, error: "" }, { service: "TheirStack", quota: null, error: expect.stringContaining("Bad key") }]);
  });
});
