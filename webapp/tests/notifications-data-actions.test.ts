import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getUser: vi.fn(),
  hasSupabase: vi.fn(() => true),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: mocks.from,
    auth: { getUser: mocks.getUser },
  }),
}));

vi.mock("@/lib/data/supabase-env", () => ({
  hasSupabase: mocks.hasSupabase,
}));

import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/actions/notifications";
import { getNotifications } from "@/lib/data/notifications";

function query(data: unknown = null, error: unknown = null) {
  const result = { data, error };
  const q = {
    select: vi.fn(),
    update: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    then: (
      resolve: (v: typeof result) => unknown,
      reject: (e: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  q.select.mockReturnValue(q);
  q.update.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  q.order.mockReturnValue(q);
  q.limit.mockReturnValue(q);
  return q;
}

beforeEach(() => {
  mocks.from.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.hasSupabase.mockReturnValue(true);
  mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getNotifications", () => {
  it("returns an empty list when truly empty or signed out", async () => {
    mocks.from.mockReturnValueOnce(query([]));
    expect(await getNotifications()).toEqual([]);

    mocks.getUser.mockResolvedValueOnce({ data: { user: null } });
    expect(await getNotifications()).toEqual([]);
  });

  it("propagates query failures instead of faking an empty notifications list", async () => {
    mocks.from.mockReturnValueOnce(query(null, { message: "db down" }));
    await expect(getNotifications()).rejects.toThrow(
      "Notifications unavailable",
    );
  });
});

describe("notification read actions", () => {
  it("scopes markNotificationRead to recipient_id and only revalidates on success", async () => {
    expect(await markNotificationRead("", "uz")).toEqual({ ok: false });

    const okQuery = query();
    mocks.from.mockReturnValueOnce(okQuery);
    expect(await markNotificationRead("n-1", "uz")).toEqual({ ok: true });
    expect(okQuery.update).toHaveBeenCalledWith({ is_read: true });
    expect(okQuery.eq).toHaveBeenCalledWith("id", "n-1");
    expect(okQuery.eq).toHaveBeenCalledWith("recipient_id", "user-1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/uz/account/notifications",
    );

    mocks.revalidatePath.mockReset();
    mocks.from.mockReturnValueOnce(query(null, { message: "timeout" }));
    expect(await markNotificationRead("n-1", "uz")).toEqual({ ok: false });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns ok: false and skips revalidation when markAllNotificationsRead fails", async () => {
    const okQuery = query();
    mocks.from.mockReturnValueOnce(okQuery);
    expect(await markAllNotificationsRead("ru")).toEqual({ ok: true });
    expect(okQuery.eq).toHaveBeenCalledWith("recipient_id", "user-1");
    expect(okQuery.eq).toHaveBeenCalledWith("is_read", false);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/ru/account/notifications",
    );

    mocks.revalidatePath.mockReset();
    mocks.from.mockReturnValueOnce(query(null, { message: "timeout" }));
    expect(await markAllNotificationsRead("ru")).toEqual({ ok: false });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
