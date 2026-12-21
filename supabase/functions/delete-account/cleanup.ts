// The RPC returns literal Storage object names, including nested directories.
// Read page one again after removal. Offset paging on a shrinking inventory
// skips objects. A retry resumes from whatever Storage still holds.
export type AccountObject = { bucket_id: string; name: string };
type DeletionSteps = {
  list(): Promise<unknown>;
  remove(bucket: string, names: string[]): Promise<void>;
  deleteUser(): Promise<void>;
};

const personal = new Set([
  "avatars",
  "intro-videos",
  "resumes",
  "certificates",
]);

function validObject(row: unknown, uid: string): row is AccountObject {
  if (!row || typeof row !== "object") return false;
  const { bucket_id, name } = row as Partial<AccountObject>;
  if (typeof bucket_id !== "string" || typeof name !== "string") return false;
  const parts = name.split("/");
  if (
    parts.length < 2 || name.includes("\\") ||
    parts.some((part) => !part || part === "." || part === "..")
  ) return false;
  // Only the service-only inventory can prove ownership of a chat upload.
  if (bucket_id === "chat-attachments") {
    return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(parts[0]);
  }
  return personal.has(bucket_id) && parts[0] === uid;
}

export async function deleteAccount(
  uid: string,
  steps: DeletionSteps,
): Promise<"ok" | "cleanup_pending" | "delete_failed"> {
  try {
    let previous: AccountObject | undefined;
    // Bound a single invocation. Never report success at the work limit.
    for (let batch = 0;; batch++) {
      const rows = await steps.list();
      if (!Array.isArray(rows)) return "cleanup_pending";
      if (rows.length === 0) break;
      if (batch >= 50 || rows.length > 100) return "cleanup_pending";
      const groups = new Map<string, string[]>();
      for (const row of rows) {
        if (!validObject(row, uid)) return "cleanup_pending";
        if (
          previous?.bucket_id === row.bucket_id && previous.name === row.name
        ) {
          return "cleanup_pending";
        }
        const group = groups.get(row.bucket_id) ?? [];
        group.push(row.name);
        groups.set(row.bucket_id, group);
      }
      previous = rows[0];
      for (const [bucket, names] of groups) await steps.remove(bucket, names);
    }
  } catch {
    return "cleanup_pending";
  }

  try {
    await steps.deleteUser();
    return "ok";
  } catch {
    return "delete_failed";
  }
}
