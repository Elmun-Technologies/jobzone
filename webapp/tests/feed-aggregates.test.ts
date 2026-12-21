import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  categoryTally,
  feedStats,
  openCities,
} from "@/lib/data/feed-aggregates";

type AnyClient = Parameters<typeof categoryTally>[0];

/** A chainable stand-in for the PostgREST builder that resolves to `rows`. */
function rowsBuilder(rows: unknown[]) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "or", "not"]) b[m] = () => b;
  b.limit = async () => ({ data: rows, error: null });
  return b;
}

describe("feed aggregates (0099)", () => {
  it("reads per-category counts from the RPC, not from capped rows", async () => {
    const rpc = vi.fn(async () => ({
      data: [
        { category_name: "Savdo", open_jobs: "4210" },
        { category_name: "Ombor", open_jobs: 1800 },
      ],
      error: null,
    }));
    const from = vi.fn();
    const tally = await categoryTally({ rpc, from } as unknown as AnyClient, [
      "Toshkent",
    ]);
    expect(rpc).toHaveBeenCalledWith("feed_category_counts", {
      p_places: ["Toshkent"],
    });
    expect(from).not.toHaveBeenCalled();
    expect(tally.get("Savdo")).toBe(4210);
    expect(tally.get("Ombor")).toBe(1800);
  });

  it("falls back to the row tally when the migration is not applied yet", async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: "PGRST202", message: "not found" },
    }));
    const from = vi.fn(() =>
      rowsBuilder([
        { category_name: "Savdo" },
        { category_name: "Savdo" },
        { category_name: null },
      ]),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tally = await categoryTally({ rpc, from } as unknown as AnyClient);
    expect(tally.get("Savdo")).toBe(2);
    warn.mockRestore();
  });

  it("maps the marketplace stats row", async () => {
    const rpc = vi.fn(async () => ({
      data: [{ open_jobs: "12480", hiring_companies: 940, active_regions: 14 }],
      error: null,
    }));
    await expect(feedStats({ rpc } as unknown as AnyClient)).resolves.toEqual({
      openJobs: 12480,
      hiringCompanies: 940,
      activeRegions: 14,
    });
  });

  it("returns trimmed city names from the RPC", async () => {
    const rpc = vi.fn(async () => ({
      data: [{ city: " Toshkent " }, { city: "Andijon" }, { city: null }],
      error: null,
    }));
    await expect(
      openCities({ rpc } as unknown as AnyClient, 50),
    ).resolves.toEqual(["Toshkent", "Andijon"]);
  });
});

it("reads just the daily category counts nationally and for selected places", async () => {
  const rpc = vi.fn(async () => ({
    data: [{ category_name: "Savdo", open_jobs: 3 }],
    error: null,
  }));
  const client = { rpc } as unknown as AnyClient;
  expect((await categoryTally(client, undefined, true)).get("Savdo")).toBe(3);
  await categoryTally(client, ["Toshkent"], true);
  expect(rpc).toHaveBeenNthCalledWith(1, "daily_category_counts", {
    p_places: null,
  });
  expect(rpc).toHaveBeenNthCalledWith(2, "daily_category_counts", {
    p_places: ["Toshkent"],
  });
});
