/** Both the dashboard and the candidate picker use the same eligibility
 * check. Ownership, company status and candidate visibility are checked
 * again by the authenticated local_candidates RPC. */
export function canFindCandidates(row: Record<string, unknown>) {
  return (
    row.status === "open" &&
    !row.blocked_at &&
    (row.expires_at == null ||
      (typeof row.expires_at === "string" &&
        Date.parse(row.expires_at) > Date.now()))
  );
}

export function areaLabel(...parts: unknown[]): string | null {
  const labels = parts
    .filter((part): part is string => typeof part === "string")
    .map((part) => part.trim())
    .filter(Boolean);
  return [...new Set(labels)].join(", ") || null;
}

/** Do not mix the employer's current area with any location already
 * supplied on the vacancy, including legacy city-only listings. */
export function jobWorkplace(row: Record<string, unknown>) {
  return areaLabel(row.region, row.district) ?? areaLabel(row.city);
}
