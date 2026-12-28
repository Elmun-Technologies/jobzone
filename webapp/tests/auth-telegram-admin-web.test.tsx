// @vitest-environment node
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string) => {
  const err = new Error(`NEXT_REDIRECT:${url}`);
  (err as unknown as { digest: string }).digest = `NEXT_REDIRECT;${url}`;
  throw err;
});
const revalidatePathMock = vi.fn();
const updateTagMock = vi.fn();
const headersMock = vi.fn();

const getUserMock = vi.fn();
const signUpMock = vi.fn();
const resetPasswordMock = vi.fn();
const signOutMock = vi.fn();
const invokeMock = vi.fn();
const rpcMock = vi.fn();

const adminGetUserByIdMock = vi.fn();
const adminUpdateUserByIdMock = vi.fn();
const createAdminClientMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
  updateTag: (...args: unknown[]) => updateTagMock(...args),
}));

vi.mock("next/headers", () => ({
  headers: () => headersMock(),
}));

vi.mock("@/lib/data/supabase-env", () => ({
  hasSupabase: () => true,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: getUserMock,
      signUp: signUpMock,
      resetPasswordForEmail: resetPasswordMock,
      signOut: signOutMock,
    },
    functions: {
      invoke: invokeMock,
    },
    rpc: (method: string, ...args: unknown[]) =>
      method === "admin_assured"
        ? { data: true, error: null }
        : rpcMock(method, ...args),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => createAdminClientMock(),
}));

const getOpenJobsMock = vi.fn<(q: unknown) => Promise<never[]>>(async () => []);
vi.mock("@/lib/data/jobs", () => ({
  getOpenJobs: (q: unknown) => getOpenJobsMock(q),
}));

import { setProfileAdmin } from "@/lib/actions/admin/users";
import { setProfileSuspended } from "@/lib/actions/admin/moderation";
import { upsertCategory } from "@/lib/actions/admin/categories";
import { sendBroadcast } from "@/lib/actions/admin/broadcast";
import { generateResumeSummary } from "@/lib/actions/ai-resume";
import { forwardGeocode, reverseGeocode } from "@/lib/actions/geocode";
import { loadMoreJobs } from "@/lib/actions/jobs";
import {
  deleteAccountAction,
  sendPasswordResetAction,
  signUpAction,
} from "@/lib/auth/actions";

function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

const ADMIN_ID = "00000000-0000-0000-0000-000000000001";
const TARGET_ID = "00000000-0000-0000-0000-000000000002";

beforeEach(() => {
  vi.clearAllMocks();
  createAdminClientMock.mockReturnValue({
    auth: {
      admin: {
        getUserById: adminGetUserByIdMock,
        updateUserById: adminUpdateUserByIdMock,
      },
    },
  });
  headersMock.mockResolvedValue({
    get: (name: string) => {
      if (name === "x-forwarded-proto") return "https";
      if (name === "host") return "yollla.uz";
      return null;
    },
  });
});

describe("0096 — P0 Admin privilege escalation & ban authorization gates", () => {
  it("rejects unauthenticated and non-admin callers in setProfileAdmin BEFORE touching service-role Auth Admin API", async () => {
    // 1. Unauthenticated caller + malicious locale open-redirect attempt
    getUserMock.mockResolvedValueOnce({ data: { user: null } });
    await expect(
      setProfileAdmin(fd({ locale: "/evil.com", id: TARGET_ID, isAdmin: "1" })),
    ).rejects.toThrow("NEXT_REDIRECT:/uz");
    expect(createAdminClientMock).not.toHaveBeenCalled();
    expect(adminUpdateUserByIdMock).not.toHaveBeenCalled();

    // 2. Non-admin signed-in caller attempting self-promotion
    getUserMock.mockResolvedValueOnce({
      data: {
        user: { id: TARGET_ID, app_metadata: { role: "authenticated" } },
      },
    });
    await expect(
      setProfileAdmin(fd({ locale: "ru", id: TARGET_ID, isAdmin: "1" })),
    ).rejects.toThrow("NEXT_REDIRECT:/ru");
    expect(createAdminClientMock).not.toHaveBeenCalled();
    expect(adminUpdateUserByIdMock).not.toHaveBeenCalled();

    // 3. Real admin attempting to revoke their OWN admin claim -> blocked before service-role call
    getUserMock.mockResolvedValueOnce({
      data: { user: { id: ADMIN_ID, app_metadata: { role: "admin" } } },
    });
    await expect(
      setProfileAdmin(fd({ locale: "uz", id: ADMIN_ID, isAdmin: "0" })),
    ).rejects.toThrow("NEXT_REDIRECT:/uz/admin/users?notice=err");
    expect(createAdminClientMock).not.toHaveBeenCalled();

    // 4. Real admin promoting another user -> updates Auth claim + calls RPC
    getUserMock.mockResolvedValueOnce({
      data: { user: { id: ADMIN_ID, app_metadata: { role: "admin" } } },
    });
    adminGetUserByIdMock.mockResolvedValueOnce({
      data: { user: { id: TARGET_ID, app_metadata: { provider: "email" } } },
      error: null,
    });
    adminUpdateUserByIdMock.mockResolvedValueOnce({ data: {}, error: null });
    rpcMock.mockResolvedValueOnce({ error: null });

    await setProfileAdmin(fd({ locale: "uz", id: TARGET_ID, isAdmin: "1" }));
    expect(adminUpdateUserByIdMock).toHaveBeenCalledWith(TARGET_ID, {
      app_metadata: { provider: "email", role: "admin" },
    });
    expect(rpcMock).toHaveBeenCalledWith("admin_set_profile_admin", {
      p_profile: TARGET_ID,
      p_is_admin: true,
    });
  });

  it("rejects non-admin callers and self-suspension in setProfileSuspended BEFORE touching service-role ban API", async () => {
    getUserMock.mockResolvedValueOnce({
      data: { user: { id: TARGET_ID, app_metadata: {} } },
    });
    await expect(
      setProfileSuspended(
        fd({ locale: "en", id: ADMIN_ID, suspended: "1", reason: "attack" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/en");
    expect(createAdminClientMock).not.toHaveBeenCalled();
    expect(adminUpdateUserByIdMock).not.toHaveBeenCalled();

    // Admin self-suspension blocked
    getUserMock.mockResolvedValueOnce({
      data: { user: { id: ADMIN_ID, app_metadata: { role: "admin" } } },
    });
    await expect(
      setProfileSuspended(
        fd({ locale: "uz", id: ADMIN_ID, suspended: "1", reason: "self" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/uz/admin/users?notice=err");
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("validates category slugs/HTTPS banners, expires cache tags, and bounds broadcast length", async () => {
    await expect(
      upsertCategory(
        fd({ locale: "//evil.com", name: "Test", slug: "../bad slug" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/uz/admin/categories?notice=err");
    expect(rpcMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValueOnce({ data: TARGET_ID, error: null });
    await upsertCategory(
      fd({
        locale: "uz",
        name: "Haydovchi",
        slug: "Driver-Pro",
        bannerUrl: "https://cdn.yollla.uz/cat.jpg",
      }),
    );
    expect(rpcMock).toHaveBeenCalledWith(
      "admin_upsert_category",
      expect.objectContaining({ p_slug: "driver-pro" }),
    );
    expect(updateTagMock).toHaveBeenCalledWith("categories");
    expect(updateTagMock).toHaveBeenCalledWith("jobs");

    await expect(
      sendBroadcast(
        fd({
          locale: "uz",
          title: "x".repeat(201),
          body: "ok",
          audience: "all",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/uz/admin/broadcast?notice=err");
  });
});

describe("0096 — Auth actions, AI resume gate, geocode & pagination bounds", () => {
  it("defends signUpAction & sendPasswordResetAction against poisoned Host headers and clamps role", async () => {
    headersMock.mockResolvedValue({
      get: (name: string) => {
        if (name === "x-forwarded-proto") return "javascript";
        if (name === "host") return "evil.com/phish?x=";
        return null;
      },
    });
    signUpMock.mockResolvedValueOnce({ data: { session: null }, error: null });

    await expect(
      signUpAction(
        {},
        fd({
          locale: "//attacker.com",
          email: "u@yollla.uz",
          password: "secret123",
          role: "admin",
          tos: "on",
        }),
      ),
    ).rejects.toThrow(/NEXT_REDIRECT:\/uz\/sign-in\?/);

    expect(signUpMock).toHaveBeenCalledWith({
      email: "u@yollla.uz",
      password: "secret123",
      options: {
        data: { role: "job_seeker", locale: "uz" },
        emailRedirectTo:
          "https://yollla.uz/auth/callback?next=%2Fuz%2Faccount%3Fsignup%3D1",
      },
    });

    resetPasswordMock.mockResolvedValueOnce({ data: {}, error: null });
    const resetRes = await sendPasswordResetAction(
      {},
      fd({ locale: "ru", email: "u@yollla.uz" }),
    );
    expect(resetRes).toEqual({ sent: true });
    expect(resetPasswordMock).toHaveBeenCalledWith("u@yollla.uz", {
      redirectTo: "https://yollla.uz/auth/callback?next=%2Fru%2Freset-password",
    });
  });

  it("verifies live user and invokes delete-account Edge Function via supabase.functions.invoke", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null } });
    const noSess = await deleteAccountAction(
      {},
      fd({ locale: "uz", confirm: "delete", reason: "bye" }),
    );
    expect(noSess).toEqual({ error: "no_session" });
    expect(invokeMock).not.toHaveBeenCalled();

    getUserMock.mockResolvedValueOnce({ data: { user: { id: TARGET_ID } } });
    invokeMock.mockResolvedValueOnce({ data: { ok: true }, error: null });
    await expect(
      deleteAccountAction(
        {},
        fd({ locale: "uz", confirm: "DELETE", reason: "moving abroad" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/uz/");
    expect(invokeMock).toHaveBeenCalledWith("delete-account", {
      body: {},
    });
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });

  it("gates generateResumeSummary on auth.getUser() and clamps geocode + loadMoreJobs inputs", async () => {
    const prevKey = process.env.GLM_API_KEY;
    process.env.GLM_API_KEY = "glm-test-key";
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      getUserMock.mockResolvedValueOnce({ data: { user: null } });
      const res = await generateResumeSummary({
        aiConsent: true,
        position: "Haydovchi",
        locale: "uz",
      });
      expect(res.source).toBe("template");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      if (prevKey === undefined) delete process.env.GLM_API_KEY;
      else process.env.GLM_API_KEY = prevKey;
    }

    expect(await reverseGeocode(95, 69.2, "uz")).toBeNull();
    expect(await reverseGeocode(41.3, -195, "uz")).toBeNull();
    expect(await forwardGeocode("ab", "uz")).toBeNull();

    await loadMoreJobs({ limit: 99999 }, -42);
    expect(getOpenJobsMock).toHaveBeenCalledWith({ limit: 60, offset: 0 });
  });
});

describe("0096 — Edge Function auth, Telegram HTML, Storage cleanup & Meilisearch invariants", () => {
  it("verifies _shared/auth.ts, AI functions, Telegram functions, delete-account & meili-sync hardening", () => {
    const sharedAuth = readFileSync(
      new URL("../../supabase/functions/_shared/auth.ts", import.meta.url),
      "utf8",
    );
    expect(sharedAuth).toContain(
      "export async function requireUserOrEdgeSecret",
    );
    expect(sharedAuth).not.toContain("i % b.length");

    const genJob = readFileSync(
      new URL(
        "../../supabase/functions/generate-job-content/index.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(genJob).toContain("requireUserOrEdgeSecret(req)");

    const parseRes = readFileSync(
      new URL(
        "../../supabase/functions/parse-resume/index.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(parseRes).toContain("requireUserOrEdgeSecret(req)");
    expect(parseRes).toContain("14_000_000");

    const tgWebhook = readFileSync(
      new URL(
        "../../supabase/functions/telegram-webhook/index.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(tgWebhook).toContain('.rpc("complete_telegram_link"');

    const tgChannel = readFileSync(
      new URL(
        "../../supabase/functions/telegram-channel-post/index.ts",
        import.meta.url,
      ),
      "utf8",
    );
    const tgDelivery = readFileSync(
      new URL(
        "../../supabase/functions/_shared/channel-delivery.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(tgDelivery).toContain('parse_mode: "HTML"');
    expect(tgDelivery).toContain('from "./channel-post-text.ts"');
    expect(tgChannel).toContain("company?.blocked_at");
    // The post text (0108: uz/ru) escapes everything it interpolates.
    const tgText = readFileSync(
      new URL(
        "../../supabase/functions/_shared/channel-post-text.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(tgText).toContain("escapeHtml(clip(String(job.title");
    expect(tgText).toContain("escapeHtml(clip(job.company_name");

    const delAcc = readFileSync(
      new URL(
        "../../supabase/functions/delete-account/index.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(delAcc).toContain('service.rpc("account_storage_batch"');
    expect(delAcc).toContain("p_user: userId");
    expect(delAcc).toContain("service.storage.from(bucket).remove(names)");
    expect(delAcc).not.toContain("log_account_deletion");

    const meiliSync = readFileSync(
      new URL("../../supabase/functions/meili-sync/index.ts", import.meta.url),
      "utf8",
    );
    expect(meiliSync).toContain("Boolean(job.blocked_at)");
    expect(meiliSync).toContain("company?.blocked_at");
  });
});
