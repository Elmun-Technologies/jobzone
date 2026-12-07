import { describe, expect, it } from "vitest";

import { apostrophesAsWildcard, ilikeSearchTerm } from "@/lib/search-term";

describe("ilikeSearchTerm", () => {
  it("lets every apostrophe variant stand for the others", () => {
    for (const q of [
      "o'qituvchi",
      "o‘qituvchi",
      "o’qituvchi",
      "oʻqituvchi",
      "o`qituvchi",
    ]) {
      expect(ilikeSearchTerm(q)).toBe("o_qituvchi");
    }
    expect(ilikeSearchTerm("ta'mirlash")).toBe("ta_mirlash");
    expect(ilikeSearchTerm("taʼmirlash")).toBe("ta_mirlash");
  });

  it("strips the or() grammar and ilike's own wildcards", () => {
    expect(ilikeSearchTerm("a,b(c)d*e%f\\g:h")).toBe("a b c d e f g h");
    expect(ilikeSearchTerm("  haydovchi  ")).toBe("haydovchi");
    expect(ilikeSearchTerm(",()")).toBe("");
  });

  it("drops a term that would match everything", () => {
    expect(ilikeSearchTerm("'")).toBe("");
    expect(ilikeSearchTerm(" ʻ ’ ")).toBe("");
    expect(ilikeSearchTerm("_")).toBe("");
  });

  it("leaves a plain term alone", () => {
    expect(ilikeSearchTerm("Сварщик")).toBe("Сварщик");
  });
});

describe("apostrophesAsWildcard", () => {
  it("rewrites apostrophes only, after an escape step", () => {
    expect(apostrophesAsWildcard("Oʻzbek\\_Savdo")).toBe("O_zbek\\_Savdo");
  });
});
