import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { getPrivacyPolicy, getTermsOfService } from "@/lib/legal";
import uz from "../messages/uz.json";
import ru from "../messages/ru.json";
import en from "../messages/en.json";
import { PrivacyOption } from "@/components/account/profile-privacy";
import { setProfileVisibility } from "@/lib/actions/profile-privacy";

const { auth, update, eq, single, refresh } = vi.hoisted(() => ({
  auth: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  single: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/auth/user", () => ({ getCurrentUser: auth }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const builder = { update, eq, select: () => ({ single }) };
    update.mockReturnValue(builder);
    eq.mockReturnValue(builder);
    return { from: () => builder };
  },
}));
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: "owner" });
});

describe("profile sharing", () => {
  it("refuses stale accounts, missing sessions and invalid preferences", async () => {
    expect(await setProfileVisibility("previous", "area", true)).toBe(false);
    auth.mockResolvedValueOnce(null);
    expect(await setProfileVisibility("owner", "area", true)).toBe(false);
    expect(await setProfileVisibility("owner", "name" as "area", true)).toBe(
      false,
    );
    expect(
      await setProfileVisibility("owner", "area", "yes" as unknown as boolean),
    ).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
  it("updates only the selected preference and checks the returned row", async () => {
    single
      .mockResolvedValueOnce({ data: { share_commute_area: true } })
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { is_open_to_work: true } });
    expect(await setProfileVisibility("owner", "area", true)).toBe(true);
    expect(update).toHaveBeenCalledWith({ share_commute_area: true });
    expect(eq).toHaveBeenCalledWith("id", "owner");
    expect(eq).toHaveBeenCalledWith("role", "job_seeker");
    expect(await setProfileVisibility("owner", "offers", false)).toBe(false);
    expect(await setProfileVisibility("owner", "offers", false)).toBe(false);
    expect(update).toHaveBeenLastCalledWith({ is_open_to_work: false });
  });
  for (const [locale, messages] of Object.entries({ uz, ru, en })) {
    it(
      "retains the choice after an unsuccessful write in " + locale,
      async () => {
        single
          .mockRejectedValueOnce(new Error("internal-only"))
          .mockResolvedValueOnce({ data: { share_commute_area: false } });
        render(
          <NextIntlClientProvider locale={locale} messages={messages}>
            <PrivacyOption option="area" value={true} account="owner" />
            <PrivacyOption option="offers" value={false} account="owner" />
          </NextIntlClientProvider>,
        );
        const t = messages.settings.privacy;
        const button = screen.getByRole("button", { name: t.area });
        fireEvent.click(button);
        expect(await screen.findByRole("alert")).toHaveTextContent(t.failed);
        expect(button).toHaveAttribute("aria-pressed", "true");
        fireEvent.click(button);
        await waitFor(() =>
          expect(button).toHaveAttribute("aria-pressed", "false"),
        );
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("button", { name: t.offers })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
      },
    );
  }
});
it("keeps legal anchors and data recipient disclosures consistent", () => {
  for (const fn of [getPrivacyPolicy, getTermsOfService]) {
    const ids = fn("uz").sections.map((s) => s.id);
    for (const locale of ["uz", "ru", "en"]) {
      const doc = fn(locale);
      expect(doc.sections.map((s) => s.id)).toEqual(ids);
      expect(new Set(ids).size).toBe(ids.length);
      expect(doc.sections.every((s) => s.paragraphs.length > 0)).toBe(true);
    }
  }
  for (const locale of ["uz", "ru", "en"]) {
    const doc = getPrivacyPolicy(locale);
    const body = doc.sections.flatMap((s) => s.paragraphs).join(" ");
    expect(doc.sections.some((s) => s.id === "rights")).toBe(true);
    for (const provider of [
      "Anthropic",
      "Z.ai",
      "Sentry",
      "PostHog",
      "Telegram",
    ])
      expect(body).toContain(provider);
  }
});
