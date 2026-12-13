import { describe, expect, it } from "vitest";

import {
  orderImportSources,
  parseImportSourceLines,
} from "@/lib/admin/import-sources";

describe("pasted import sources", () => {
  it("reads a Telegram channel in every form it gets copied in", () => {
    const { sources, invalid } = parseImportSourceLines(
      [
        "@Ish_Toshkent",
        "t.me/uzjobs",
        "https://t.me/s/Vakansiya_UZ?before=120",
        "https://telegram.me/ishbor/55",
        "samarqand_ish",
      ].join("\n"),
    );
    expect(invalid).toEqual([]);
    expect(sources).toEqual([
      { kind: "telegram", handle: "ish_toshkent" },
      { kind: "telegram", handle: "uzjobs" },
      { kind: "telegram", handle: "vakansiya_uz" },
      { kind: "telegram", handle: "ishbor" },
      { kind: "telegram", handle: "samarqand_ish" },
    ]);
  });

  it("tells a feed from a listing page by its address", () => {
    const { sources } = parseImportSourceLines(
      [
        "https://jobs.example.uz/rss",
        "https://jobs.example.uz/feed/",
        "https://jobs.example.uz/vacancies.xml",
        "https://jobs.example.uz/list?format=rss",
        "https://jobs.example.uz/vacancies?page=1",
      ].join("\n"),
    );
    expect(sources.map((s) => s.kind)).toEqual([
      "rss",
      "rss",
      "rss",
      "rss",
      "web",
    ]);
    expect(sources[4].handle).toBe("https://jobs.example.uz/vacancies?page=1");
  });

  it("keeps one of each, whatever the spelling", () => {
    const { sources } = parseImportSourceLines(
      "@uzjobs\nhttps://t.me/UzJobs\nuzjobs\n\n  \n",
    );
    expect(sources).toEqual([{ kind: "telegram", handle: "uzjobs" }]);
  });

  it("reads the link and ignores a note after it", () => {
    const { sources } = parseImportSourceLines(
      "@uzjobs\tToshkent ishlari\nhttps://jobs.example.uz/rss, asosiy lenta",
    );
    expect(sources).toEqual([
      { kind: "telegram", handle: "uzjobs" },
      { kind: "rss", handle: "https://jobs.example.uz/rss" },
    ]);
  });

  it("rejects what has no public page to read", () => {
    const { sources, invalid } = parseImportSourceLines(
      [
        "https://t.me/+3j8LA92azfE5ZjBi",
        "t.me/joinchat/AAAAAE",
        "http://plain.example.uz/jobs",
        "@ab",
        "Toshkentdagi ishlar",
        "https://localhost/jobs",
      ].join("\n"),
    );
    expect(sources).toEqual([]);
    expect(invalid).toHaveLength(6);
  });
});

describe("a long source list", () => {
  it("puts failing sources first, unread ones next, the rest by name", () => {
    const row = (
      handle: string,
      lastError: string | null,
      lastRunAt: string | null,
    ) => ({ handle, lastError, lastRunAt });
    const rows = [
      row("zeta", null, "2026-12-12T10:00:00Z"),
      row("new_one", null, null),
      row("broken_b", "no public posts page", "2026-12-12T10:00:00Z"),
      row("alpha", null, "2026-12-12T10:00:00Z"),
      row("broken_a", "HTTP 404", null),
    ];
    expect(orderImportSources(rows).map((r) => r.handle)).toEqual([
      "broken_a",
      "broken_b",
      "new_one",
      "alpha",
      "zeta",
    ]);
    // The list handed in is left as it was.
    expect(rows[0].handle).toBe("zeta");
  });
});
