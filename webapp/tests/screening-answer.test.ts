import { describe, expect, it } from "vitest";

import { screeningAnswerText } from "@/lib/screening-answer";

describe("screeningAnswerText", () => {
  it("shows web yes/no answers in the reader's language", () => {
    expect(screeningAnswerText("yes", "Ha", "Yoʻq")).toBe("Ha");
    expect(screeningAnswerText("no", "Ha", "Yoʻq")).toBe("Yoʻq");
  });

  it("shows mobile boolean answers the same way", () => {
    expect(screeningAnswerText(true, "Ha", "Yoʻq")).toBe("Ha");
    expect(screeningAnswerText(false, "Ha", "Yoʻq")).toBe("Yoʻq");
  });

  it("keeps any other answer as typed", () => {
    expect(screeningAnswerText("3 yil", "Ha", "Yoʻq")).toBe("3 yil");
    expect(screeningAnswerText(5, "Ha", "Yoʻq")).toBe("5");
    expect(screeningAnswerText(null, "Ha", "Yoʻq")).toBe("");
  });
});
