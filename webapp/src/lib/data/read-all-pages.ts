/** Rows the API returns for one request, whatever `limit` asks for. */
export const PAGE_ROWS = 1000;

/** A sitemap file holds 50 000 URLs; stop well before that. */
const MAX_ROWS = 40_000;

/**
 * Reads a query to its end, page by page. The query needs a stable order. A
 * row that moves to the next page while it is read is returned once. When a
 * later page fails, what was read so far is still returned.
 */
export async function readAllPages<T extends { id: unknown }>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows = new Map<unknown, T>();
  for (let from = 0; from < MAX_ROWS; from += PAGE_ROWS) {
    const { data, error } = await page(from, from + PAGE_ROWS - 1);
    if (error) {
      if (from === 0) throw error;
      console.error("readAllPages stopped at", from, error);
      break;
    }
    for (const row of data ?? []) rows.set(row.id, row);
    if ((data?.length ?? 0) < PAGE_ROWS) break;
  }
  return [...rows.values()];
}
