import { describe, expect, it } from "vitest";

import {
  safeSourceHref,
  telegramContactHref,
} from "@/components/jobs/source-cta";
import { jobPostingJsonLd } from "@/lib/seo";

import { makeJob } from "./fixtures";

describe("imported vacancy (0109) links", () => {
  it("turns an employer's @username into a t.me link, and nothing else", () => {
    expect(telegramContactHref("@hr_korzinka")).toBe(
      "https://t.me/hr_korzinka",
    );
    expect(telegramContactHref("hr_korzinka")).toBe("https://t.me/hr_korzinka");
    expect(telegramContactHref("+998901112233")).toBeNull();
    expect(telegramContactHref("@a b")).toBeNull();
    expect(telegramContactHref(null)).toBeNull();
  });

  it("lets only http(s) source links out", () => {
    expect(safeSourceHref("https://t.me/ish/41")).toBe("https://t.me/ish/41");
    expect(safeSourceHref("javascript:alert(1)")).toBeNull();
    expect(safeSourceHref(null)).toBeNull();
  });

  it("tells Google an imported vacancy is not applied for here", () => {
    expect(jobPostingJsonLd(makeJob()).directApply).toBe(true);
    expect(
      jobPostingJsonLd(makeJob({ sourceUrl: "https://t.me/ish/41" }))
        .directApply,
    ).toBe(false);
  });
});
