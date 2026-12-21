import { AuthSessionMissingError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));

import { toggleBookmark } from "@/lib/actions/bookmark";
import { saveSearch } from "@/lib/actions/saved-search";
import { saveResume } from "@/lib/actions/resume";
import { getMyResume } from "@/lib/data/resume";
import { EMPTY_RESUME } from "@/lib/data/resume-draft";

beforeEach(() => {
  getUser.mockReset();
  // What @supabase/ssr reports for a visitor with no auth cookie at all.
  getUser.mockResolvedValue({
    data: { user: null },
    error: new AuthSessionMissingError(),
  });
});

describe("a guest is not an error (auth-last)", () => {
  it("routes bookmark and search saves to sign-in for a missing session", async () => {
    await expect(toggleBookmark("job")).resolves.toEqual({
      saved: false,
      signedOut: true,
    });
    await expect(
      saveSearch({ name: "Driver", locale: "uz", keywords: "Driver" }),
    ).resolves.toEqual({ signedOut: true });
  });

  it("retains real auth errors on saves", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: new Error("offline"),
    });
    await expect(toggleBookmark("job")).resolves.toEqual({
      saved: false,
      error: true,
    });
    await expect(
      saveSearch({ name: "Driver", locale: "uz", keywords: "Driver" }),
    ).resolves.toEqual({ error: true });
  });

  it("opens the résumé wizard empty instead of throwing", async () => {
    await expect(getMyResume()).resolves.toEqual(EMPTY_RESUME);
  });

  it("asks a guest to sign in on save instead of reporting a failure", async () => {
    await expect(saveResume(EMPTY_RESUME)).resolves.toEqual({
      signedOut: true,
    });
  });
});
