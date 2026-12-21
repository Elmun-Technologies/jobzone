import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../messages/en.json";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ error: null })),
  key: vi.fn(async () => "fake-key"),
  fetch: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), Link: "a" }));
vi.mock("@/lib/server-integrations", () => ({ serverIntegrationSecret: mocks.key }));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: mocks.rpc,
    auth: { getUser: async () => ({ data: { user: { id: "seeker" } } }) },
  }),
}));

import { generateResumeSummary } from "@/lib/actions/ai-resume";
import { startScreening } from "@/lib/actions/ai-screening";
import { readMyScreening } from "@/lib/ai-screening";
import { ScreeningFlow } from "@/components/ai-screening/screening-flow";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("fetch", mocks.fetch);
  vi.stubEnv("GLM_BASE_URL", "");
  mocks.fetch.mockImplementation(async () => Response.json({
    choices: [{ message: { content: "A draft" } }],
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("AI data sharing", () => {
  const input = { position: "Driver", locale: "uz", city: "Tashkent", notes: "Worked at Company" };

  it("skips the provider unless consent is explicitly true", async () => {
    for (const aiConsent of [undefined, false, "true" as unknown as boolean]) {
      expect((await generateResumeSummary({ ...input, aiConsent })).source).toBe("template");
    }
    expect(mocks.key).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("does not send a city or unselected notes and never follows redirects", async () => {
    expect((await generateResumeSummary({ ...input, aiConsent: true })).summary).toBe("A draft");
    const [url, request] = mocks.fetch.mock.calls[0];
    expect(url).toMatch(/^https:\/\/api\.z\.ai\//);
    expect(request).toMatchObject({ redirect: "error", cache: "no-store" });
    expect(request.body).toContain("Driver");
    expect(request.body).not.toMatch(/Tashkent|Worked at Company/);
    await generateResumeSummary({ ...input, aiConsent: true, includeNotes: true });
    expect(mocks.fetch.mock.calls[1][1].body).toContain(input.notes);
  });

  it("falls back locally for contact details or unexpected provider destinations", async () => {
    for (const notes of ["abc@test.local", "+998 90 123 45 67", "AB1234567"]) {
      await generateResumeSummary({ ...input, aiConsent: true, includeNotes: true, notes });
    }
    vi.stubEnv("GLM_BASE_URL", "https://example.invalid");
    await generateResumeSummary({ ...input, aiConsent: true });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("requires screening consent per application while keeping decline available", async () => {
    const id = "12345678-1234-1234-1234-123456789012";
    const invite = readMyScreening({ status: "invited", test_size: 8, test_minutes: 12 })!;
    const page = (applicationId: string) => (
      <NextIntlClientProvider locale="en" messages={en}>
        <ScreeningFlow applicationId={applicationId} screening={invite} />
      </NextIntlClientProvider>
    );
    const { rerender } = render(page(id));
    const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
    expect(screen.getByText(en.aiScreening.privacyNotice)).toBeTruthy();
    expect(button(en.aiScreening.start).disabled).toBe(true);
    expect(button(en.aiScreening.decline).disabled).toBe(false);
    expect((await startScreening(id, "uz", "en", false)).ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(en.aiScreening.privacyConsent));
    rerender(page(id.replace("1234", "ffff")));
    expect(button(en.aiScreening.start).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(en.aiScreening.privacyConsent));
    fireEvent.click(button(en.aiScreening.start));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(1));
  });
});
