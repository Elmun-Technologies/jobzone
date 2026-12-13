import { describe, expect, it } from "vitest";

import {
  broadcastsLeft,
  COLLECTION_KEYS,
  readBroadcastQuota,
  readCollectionKey,
  readWorkerVerification,
} from "@/lib/seeker-plus";

describe("seeker plus (0119)", () => {
  it("keeps the collections in the database's order", () => {
    // premium_collection_keys() and the mobile twin list the same keys.
    expect([...COLLECTION_KEYS]).toEqual([
      "high_pay",
      "premium_employers",
      "drivers",
      "no_experience",
      "women_friendly",
    ]);
  });

  it("reads a ?c= value, falling back to the first collection", () => {
    expect(readCollectionKey("drivers")).toBe("drivers");
    expect(readCollectionKey(["women_friendly", "x"])).toBe("women_friendly");
    expect(readCollectionKey("nope")).toBe("high_pay");
    expect(readCollectionKey(undefined)).toBe("high_pay");
  });

  it("reads the broadcast quota and what is left", () => {
    const q = readBroadcastQuota([{ used: 7, quota: 20, available: true }]);
    expect(q).toEqual({ used: 7, quota: 20, available: true });
    expect(broadcastsLeft(q)).toBe(13);
    expect(
      broadcastsLeft(
        readBroadcastQuota([{ used: 25, quota: 20, available: true }]),
      ),
    ).toBe(0);
    // No limit while subscriptions are off.
    expect(
      broadcastsLeft(
        readBroadcastQuota([{ used: 3, quota: null, available: true }]),
      ),
    ).toBeNull();
    // No plan, or nothing read: nothing can go.
    expect(broadcastsLeft(readBroadcastQuota([]))).toBe(0);
    expect(
      broadcastsLeft(
        readBroadcastQuota([{ used: 0, quota: null, available: false }]),
      ),
    ).toBe(0);
  });

  it("reads the verification request", () => {
    expect(
      readWorkerVerification([
        {
          status: "pending",
          priority: true,
          created_at: "2026-12-01T10:00:00Z",
          note: null,
        },
      ]),
    ).toEqual({
      status: "pending",
      priority: true,
      createdAt: "2026-12-01T10:00:00Z",
      note: null,
    });
    expect(
      readWorkerVerification([{ status: "rejected", note: "Hujjat oʻqilmadi" }])
        .note,
    ).toBe("Hujjat oʻqilmadi");
    expect(readWorkerVerification([{ status: "weird" }]).status).toBe("none");
    expect(readWorkerVerification(null).status).toBe("none");
  });
});
