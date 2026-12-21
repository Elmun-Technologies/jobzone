import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  insert: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "viewer" } } }) },
    from: () => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: db.maybeSingle,
      insert: db.insert,
      delete: db.remove,
    }),
  }),
}));

import { toggleBookmark } from "@/lib/actions/bookmark";

beforeEach(() => vi.clearAllMocks());

it("handles stale save and remove intentions without reversing the change", async () => {
  db.maybeSingle
    .mockResolvedValueOnce({ data: { id: "existing" } })
    .mockResolvedValueOnce({ data: null });
  await expect(toggleBookmark("job", false)).resolves.toEqual({
    saved: true,
    unchanged: true,
  });
  await expect(toggleBookmark("job", true)).resolves.toEqual({
    saved: false,
    unchanged: true,
  });
  expect(db.insert).not.toHaveBeenCalled();
  expect(db.remove).not.toHaveBeenCalled();
});

it("tells a new bookmark apart from a race and failed insert", async () => {
  db.maybeSingle.mockResolvedValue({ data: null });
  db.insert
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValueOnce({ error: { code: "23505" } })
    .mockResolvedValueOnce({ error: { code: "denied" } });
  await expect(toggleBookmark("job", false)).resolves.toEqual({ saved: true });
  await expect(toggleBookmark("job", false)).resolves.toEqual({
    saved: true,
    unchanged: true,
  });
  await expect(toggleBookmark("job", false)).resolves.toEqual({
    saved: false,
    error: true,
  });
});
