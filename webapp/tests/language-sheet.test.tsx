import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/jobs" }));
vi.mock("@/lib/actions/profile", () => ({ setPreferredLocale: vi.fn() }));
vi.mock("@/lib/draft-stash", () => ({ captureDrafts: vi.fn() }));
vi.mock("@/lib/locale-nav", () => ({ goToLocale: vi.fn() }));

import { LanguageSheet } from "@/components/layout/language-sheet";
import { LANGUAGE_CHOSEN_EVENT } from "@/lib/locale-choice";

afterEach(() => cleanup());

describe("language chooser", () => {
  it("dismisses on Escape and releases the consent banner", () => {
    const onChoice = vi.fn();
    window.addEventListener(LANGUAGE_CHOSEN_EVENT, onChoice);
    render(<LanguageSheet />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onChoice).toHaveBeenCalledTimes(1);
    window.removeEventListener(LANGUAGE_CHOSEN_EVENT, onChoice);
  });
});
