/**
 * Seeker plan features of 0119: premium collections, résumé broadcast and the
 * worker verification request. Pure readers of the RPC answers, shared by the
 * pages and the tests (the mobile twin is `seeker_plus.dart`).
 */

/** The collections, in the order both clients show them. */
export const COLLECTION_KEYS = [
  "high_pay",
  "premium_employers",
  "drivers",
  "no_experience",
  "women_friendly",
] as const;

export type CollectionKey = (typeof COLLECTION_KEYS)[number];

/** A `?c=` value, or the first collection when it is missing or unknown. */
export function readCollectionKey(raw: unknown): CollectionKey {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return (COLLECTION_KEYS as readonly string[]).includes(v as string)
    ? (v as CollectionKey)
    : COLLECTION_KEYS[0];
}

/** This month's résumé broadcasts: quota null = no limit. */
export interface BroadcastQuota {
  used: number;
  quota: number | null;
  available: boolean;
}

export function readBroadcastQuota(data: unknown): BroadcastQuota {
  const row = (Array.isArray(data) ? data[0] : data) as
    Record<string, unknown> | null | undefined;
  if (!row) return { used: 0, quota: 0, available: false };
  return {
    used: Number(row.used ?? 0),
    quota: typeof row.quota === "number" ? row.quota : null,
    available: row.available === true,
  };
}

/** How many more may go this month (null = no limit). */
export function broadcastsLeft(q: BroadcastQuota): number | null {
  if (!q.available) return 0;
  return q.quota === null ? null : Math.max(q.quota - q.used, 0);
}

export type VerificationStatus = "none" | "pending" | "approved" | "rejected";

export interface WorkerVerification {
  status: VerificationStatus;
  priority: boolean;
  createdAt: string | null;
  note: string | null;
}

const STATUSES: readonly VerificationStatus[] = [
  "none",
  "pending",
  "approved",
  "rejected",
];

export function readWorkerVerification(data: unknown): WorkerVerification {
  const row = (Array.isArray(data) ? data[0] : data) as
    Record<string, unknown> | null | undefined;
  const status = STATUSES.includes(row?.status as VerificationStatus)
    ? (row!.status as VerificationStatus)
    : "none";
  return {
    status,
    priority: row?.priority === true,
    createdAt: typeof row?.created_at === "string" ? row.created_at : null,
    note: typeof row?.note === "string" && row.note ? row.note : null,
  };
}
