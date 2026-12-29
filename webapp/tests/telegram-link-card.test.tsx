import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi } from "vitest";

import { TelegramLinkCard } from "@/components/account/telegram-link-card";

import messages from "../messages/uz.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/actions/telegram-link", () => ({
  startTelegramLink: async () => ({
    url: "https://t.me/Yolla_jobs_bot?start=0123456789abcdef",
  }),
  unlinkTelegram: vi.fn(),
}));

it("offers the whole /start command when the Start button is missed", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  render(
    <NextIntlClientProvider locale="uz" messages={messages}>
      <TelegramLinkCard
        locale="uz"
        state={{ bot: "Yolla_jobs_bot", linked: false, username: null }}
        intro="x"
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Telegramni ulash" }));
  expect(
    await screen.findByText("/start 0123456789abcdef"),
  ).toBeInTheDocument();
  expect(screen.getByText(/@Yolla_jobs_bot/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Nusxalash" }));
  expect(
    await screen.findByRole("button", { name: "Nusxalandi" }),
  ).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith("/start 0123456789abcdef");
});
