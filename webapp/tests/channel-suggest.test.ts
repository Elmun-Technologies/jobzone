import { describe, expect, it } from "vitest";

import { suggestChannelPlacement } from "@/lib/admin/channel-suggest";
import { UZ_REGIONS } from "@/lib/uz-regions";

describe("suggestChannelPlacement", () => {
  it("reads the region from the title or the username", () => {
    expect(
      suggestChannelPlacement({
        title: "Samarqand ish eʼlonlari",
        username: null,
      }).region,
    ).toBe("Samarqand");
    expect(
      suggestChannelPlacement({ title: "Ish bor", username: "fargona_ish" })
        .region,
    ).toBe("Farg'ona");
    expect(
      suggestChannelPlacement({ title: "Работа в Самарканде", username: null })
        .region,
    ).toBe("Samarqand");
    expect(
      suggestChannelPlacement({ title: "Vakansiyalar", username: "nukus_jobs" })
        .region,
    ).toBe("Qoraqalpog'iston");
  });

  it("tells Tashkent region from the city", () => {
    expect(
      suggestChannelPlacement({
        title: "Ташкентская область — работа",
        username: null,
      }).region,
    ).toBe("Toshkent viloyati");
    expect(
      suggestChannelPlacement({ title: "Toshkent ishlari", username: null })
        .region,
    ).toBe("Toshkent shahri");
    expect(
      suggestChannelPlacement({
        title: "Ish",
        username: "toshkent_viloyati_ish",
      }).region,
    ).toBe("Toshkent viloyati");
  });

  it("no region for a nationwide channel", () => {
    expect(
      suggestChannelPlacement({
        title: "Yolla — barcha vakansiyalar",
        username: "yollla_uz",
      }).region,
    ).toBeNull();
  });

  it("every guess is a canonical region", () => {
    for (const t of [
      "andijan",
      "bukhara",
      "termez",
      "urgench",
      "qarshi",
      "guliston",
      "jizzax",
      "navoi",
      "namangan",
    ]) {
      const r = suggestChannelPlacement({ title: t, username: null }).region;
      expect(r && UZ_REGIONS.includes(r)).toBe(true);
    }
  });

  it("guesses the language from the title's script", () => {
    expect(
      suggestChannelPlacement({ title: "Работа в Ташкенте", username: null })
        .lang,
    ).toBe("ru");
    expect(
      suggestChannelPlacement({ title: "Toshkent ishlari", username: null })
        .lang,
    ).toBe("uz");
    // Uzbek Cyrillic is Uzbek.
    expect(
      suggestChannelPlacement({ title: "Тошкент иш ўринлари", username: null })
        .lang,
    ).toBe("uz");
    expect(
      suggestChannelPlacement({ title: null, username: "ish_uz" }).lang,
    ).toBe("uz");
  });

  it("takes a channel named for daily work as one", () => {
    const guess = (title: string, username: string | null = null) =>
      suggestChannelPlacement({ title, username }).daily;
    expect(guess("Yolla — Kunlik ishlar")).toBe(true);
    expect(guess("Yolla", "yolla_kunlik")).toBe(true);
    expect(guess("Подработка Ташкент")).toBe(true);
    expect(guess("Samarqand ish eʼlonlari")).toBe(false);
  });
});
