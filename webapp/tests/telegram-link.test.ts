import { describe, expect, it } from "vitest";

import { botStartCommand, botStartUrl, botUrl } from "@/lib/telegram-link";

describe("telegram link (0116)", () => {
  it("builds the one-tap /start link", () => {
    expect(botStartUrl("Yolla_jobs_bot", "0123456789abcdef0123456789abcdef")).toBe(
      "https://t.me/Yolla_jobs_bot?start=0123456789abcdef0123456789abcdef",
    );
    expect(botUrl("@Yolla_jobs_bot")).toBe("https://t.me/Yolla_jobs_bot");
  });

  it("gives the same token as a command to send by hand", () => {
    expect(botStartCommand(botStartUrl("Yolla_jobs_bot", "abc123"))).toBe(
      "/start abc123",
    );
    expect(botStartCommand("https://t.me/Yolla_jobs_bot")).toBeNull();
    expect(botStartCommand(null)).toBeNull();
  });

  it("refuses a name or token that is not Telegram's", () => {
    expect(botUrl(null)).toBeNull();
    expect(botUrl("abc")).toBeNull();
    expect(botUrl("evil.com/x")).toBeNull();
    expect(botStartUrl("Yolla_jobs_bot", "")).toBeNull();
    expect(botStartUrl("Yolla_jobs_bot", "a b")).toBeNull();
    expect(botStartUrl("Yolla_jobs_bot", "x".repeat(65))).toBeNull();
    expect(botStartUrl(null, "abc")).toBeNull();
  });
});
