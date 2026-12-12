import { describe, expect, it } from "vitest";

import {
  describeEntitlements,
  parseEntitlements,
  readEntitlements,
  readSubscriptionSettings,
  subscriptionSettingsValue,
  subscriptionState,
  SUBSCRIPTION_SETTINGS_DEFAULTS,
} from "@/lib/admin/subscription-plans";

describe("describeEntitlements", () => {
  it("says a flag, a limit and an unlimited limit in words", () => {
    expect(
      describeEntitlements({
        early_access: true,
        saved_searches: -1,
        resume_broadcast: 20,
      }),
    ).toEqual([
      "5 mln dan yuqori va premium ishlarga darhol ariza",
      "Saqlangan qidiruvlar: cheksiz",
      "Rezyumeni ish beruvchilarga yuborish (oyiga): 20 ta",
    ]);
  });

  it("leaves out what the plan does not give", () => {
    expect(
      describeEntitlements({ analytics: false, brand_listings: 0 }),
    ).toEqual([]);
  });

  it("follows the label order, whatever order the keys are stored in", () => {
    expect(
      describeEntitlements({
        analytics: true,
        new_thing: true,
        candidate_contacts: 100,
        applicant_filters: true,
      }),
    ).toEqual([
      "Arizalar filtri",
      "Tavsiya etilgan nomzodlar kontakti (oyiga): 100 ta",
      "Tahlil",
      "new_thing",
    ]);
  });

  it("shows a key it has no label for as it is stored", () => {
    expect(describeEntitlements({ new_thing: true })).toEqual(["new_thing"]);
  });
});

describe("parseEntitlements", () => {
  it("accepts flags and whole limits from -1 up", () => {
    expect(
      parseEntitlements('{"early_access": true, "saved_searches": -1, "x": 3}'),
    ).toEqual({
      early_access: true,
      saved_searches: -1,
      x: 3,
    });
    expect(parseEntitlements("{}")).toEqual({});
  });

  it("refuses what the database functions cannot read", () => {
    for (const bad of [
      "",
      "not json",
      "[]",
      "null",
      '"text"',
      '{"a": "yes"}',
      '{"a": 1.5}',
      '{"a": -2}',
      '{"a": null}',
      '{"a": {"b": true}}',
      '{"Bad Key": true}',
    ]) {
      expect(parseEntitlements(bad), bad).toBeNull();
    }
  });
});

describe("readEntitlements", () => {
  it("keeps booleans and numbers and drops the rest", () => {
    expect(readEntitlements({ a: true, b: 2, c: "x", d: null })).toEqual({
      a: true,
      b: 2,
    });
    expect(readEntitlements(null)).toEqual({});
    expect(readEntitlements([1])).toEqual({});
  });
});

describe("subscription settings", () => {
  it("falls back to the database defaults", () => {
    expect(readSubscriptionSettings(null)).toEqual(
      SUBSCRIPTION_SETTINGS_DEFAULTS,
    );
    expect(readSubscriptionSettings({ enabled: "true", usd_uzs: -5 })).toEqual(
      SUBSCRIPTION_SETTINGS_DEFAULTS,
    );
  });

  it("round-trips through the stored shape", () => {
    const stored = subscriptionSettingsValue({
      enabled: true,
      premiumSalaryUzs: 6_000_000,
      earlyAccessHours: 24,
      usdUzs: 12_800,
    });
    expect(stored).toEqual({
      enabled: true,
      premium_salary_uzs: 6_000_000,
      early_access_hours: 24,
      usd_uzs: 12_800,
    });
    expect(readSubscriptionSettings(stored)).toEqual({
      enabled: true,
      premiumSalaryUzs: 6_000_000,
      earlyAccessHours: 24,
      usdUzs: 12_800,
    });
  });
});

describe("subscriptionState", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  const row = (
    startsAt: string,
    endsAt: string,
    cancelledAt: string | null = null,
  ) => ({
    startsAt,
    endsAt,
    cancelledAt,
  });

  it("tells running, queued, ended and cancelled apart", () => {
    expect(
      subscriptionState(
        row("2026-12-01T00:00:00Z", "2026-12-31T00:00:00Z"),
        now,
      ),
    ).toBe("running");
    expect(
      subscriptionState(
        row("2026-12-31T00:00:00Z", "2027-01-30T00:00:00Z"),
        now,
      ),
    ).toBe("queued");
    expect(
      subscriptionState(
        row("2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z"),
        now,
      ),
    ).toBe("ended");
    expect(
      subscriptionState(
        row(
          "2026-12-01T00:00:00Z",
          "2026-12-31T00:00:00Z",
          "2026-12-05T00:00:00Z",
        ),
        now,
      ),
    ).toBe("cancelled");
  });
});
