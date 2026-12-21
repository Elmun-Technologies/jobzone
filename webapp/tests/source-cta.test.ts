import { describe, expect, it } from "vitest";

import { telegramContactHref } from "@/lib/telegram-link";
import { jobPostingJsonLd } from "@/lib/seo";

import { makeJob } from "./fixtures";

describe("imported vacancy (0110) links", () => {
  it("turns an employer's @username into a t.me link, and nothing else", () => {
    expect(telegramContactHref("@hr_korzinka")).toBe(
      "https://t.me/hr_korzinka",
    );
    expect(telegramContactHref("hr_korzinka")).toBe("https://t.me/hr_korzinka");
    expect(telegramContactHref("+998901112233")).toBeNull();
    expect(telegramContactHref("@a b")).toBeNull();
    expect(telegramContactHref(null)).toBeNull();
  });

  it("tells Google an imported vacancy is not applied for here", () => {
    expect(jobPostingJsonLd(makeJob()).directApply).toBe(true);
    expect(
      jobPostingJsonLd(makeJob({ sourceUrl: "https://t.me/ish/41" }))
        .directApply,
    ).toBe(false);
  });
});
