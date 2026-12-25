import { describe, expect, it, vi } from "vitest";

import { PAGE_ROWS, readAllPages } from "@/lib/data/read-all-pages";

const rows = (n: number, start = 0) =>
  Array.from({ length: n }, (_, i) => ({ id: start + i }));

describe("readAllPages", () => {
  it("reads past the API's 1 000-row answer", async () => {
    const all = rows(4778);
    const page = vi.fn(async (from: number, to: number) => ({
      data: all.slice(from, to + 1),
      error: null,
    }));
    expect(await readAllPages(page)).toEqual(all);
    expect(page).toHaveBeenCalledTimes(5);
  });

  it("returns a row that moved to the next page once", async () => {
    const pages = [rows(PAGE_ROWS), rows(10, PAGE_ROWS - 1)];
    const got = await readAllPages(async () => ({
      data: pages.shift() ?? [],
      error: null,
    }));
    expect(got).toHaveLength(PAGE_ROWS + 9);
  });

  it("keeps what it has when a later page fails, not when the first does", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const got = await readAllPages(async (from) =>
      from === 0
        ? { data: rows(PAGE_ROWS), error: null }
        : { data: null, error: new Error("timeout") },
    );
    expect(got).toHaveLength(PAGE_ROWS);
    await expect(
      readAllPages(async () => ({ data: null, error: new Error("down") })),
    ).rejects.toThrow("down");
    log.mockRestore();
  });
});
