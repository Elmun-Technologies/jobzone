import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
  hasSupabase: vi.fn(() => true),
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: mocks.rpc,
  }),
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

import { GET, POST } from "@/app/api/unsubscribe/route";
import { UnsubscribeForm } from "@/components/account/unsubscribe-form";
import { applyEmailPrefByToken } from "@/lib/actions/notification-settings";
import {
  DEFAULT_NOTIFICATION_PREFS,
  getNotificationPrefs,
  lookupEmailPrefsByToken,
} from "@/lib/data/notification-settings";

const VALID_TOKEN = "11111111-2222-3333-4444-555555555555";

function maybeSingleQuery(data: unknown, error: unknown = null) {
  const q = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
  };
  q.select.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  return q;
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  mocks.from.mockReset();
  mocks.rpc.mockReset();
  mocks.hasSupabase.mockReturnValue(true);
  mocks.getUser.mockResolvedValue({
    data: { user: { id: "user-1" } },
    error: null,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("getNotificationPrefs", () => {
  it("throws on query failure instead of returning all-on defaults that could overwrite user opt-outs", async () => {
    mocks.from.mockReturnValueOnce(
      maybeSingleQuery(null, { message: "connection reset" }),
    );
    await expect(getNotificationPrefs()).rejects.toThrow(
      "Notification preferences unavailable",
    );
  });

  it("falls back to column defaults only when the row is genuinely absent", async () => {
    mocks.from.mockReturnValueOnce(maybeSingleQuery(null, null));
    expect(await getNotificationPrefs()).toEqual(DEFAULT_NOTIFICATION_PREFS);
  });
});

describe("lookupEmailPrefsByToken & one-click /api/unsubscribe", () => {
  it("distinguishes valid, unknown (null data), and unavailable (RPC error) tokens", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: {
        email_job_match: false,
        email_marketing: false,
        email_messages: false,
        email_application: true,
        email_reviews: false,
      },
      error: null,
    });
    const ok = await lookupEmailPrefsByToken(VALID_TOKEN);
    expect(ok.status).toBe("ok");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await lookupEmailPrefsByToken(VALID_TOKEN)).toEqual({
      status: "invalid",
    });

    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "db timeout" },
    });
    expect(await lookupEmailPrefsByToken(VALID_TOKEN)).toEqual({
      status: "unavailable",
    });
  });

  it("returns 503 on transient one-click POST errors, 200 on P0002 or success, and preserves locale on GET", async () => {
    const badReq = new NextRequest(
      "https://yolla.uz/api/unsubscribe?token=bad",
      { method: "POST" },
    );
    expect((await POST(badReq)).status).toBe(400);

    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "08006", message: "connection failure" },
    });
    const transientReq = new NextRequest(
      `https://yolla.uz/api/unsubscribe?token=${VALID_TOKEN}&scope=marketing`,
      { method: "POST" },
    );
    expect((await POST(transientReq)).status).toBe(503);

    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0002", message: "unknown token" },
    });
    const revokedReq = new NextRequest(
      `https://yolla.uz/api/unsubscribe?token=${VALID_TOKEN}&scope=marketing`,
      { method: "POST" },
    );
    expect((await POST(revokedReq)).status).toBe(200);

    const getReq = new NextRequest(
      `https://yolla.uz/api/unsubscribe?token=${VALID_TOKEN}&scope=job_match&locale=ru`,
    );
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(307);
    expect(getRes.headers.get("location")).toBe(
      `https://yolla.uz/ru/unsubscribe?scope=job_match&token=${VALID_TOKEN}`,
    );
  });
});

describe("UnsubscribeForm & applyEmailPrefByToken", () => {
  it("keeps the form retryable on transient errors and preserves post-unsubscribe undo state", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "08006", message: "offline" },
    });

    render(
      <UnsubscribeForm
        token={VALID_TOKEN}
        scope="marketing"
        prefs={null}
        locale="uz"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "unsubscribeCta" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("failed"),
    );
    // Retry button must still be rendered!
    expect(
      screen.getByRole("button", { name: "unsubscribeCta" }),
    ).toBeInTheDocument();

    // Direct check on applyEmailPrefByToken preserving prev state when undo fails transiently.
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "08006", message: "offline" },
    });
    const fd = new FormData();
    fd.set("token", VALID_TOKEN);
    fd.set("scope", "marketing");
    fd.set("enabled", "1");
    const prev = {
      prefs: {
        email_job_match: true,
        email_marketing: false,
        email_messages: false,
        email_application: true,
        email_reviews: false,
      },
      scope: "marketing",
      enabled: false,
    };
    const next = await applyEmailPrefByToken(prev, fd);
    expect(next.error).toBe("unknown");
    expect(next.prefs).toEqual(prev.prefs);
  });
});
