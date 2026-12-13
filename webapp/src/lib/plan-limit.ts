/**
 * Reads a plan-limit error the database raises (0115/0117: the message is the
 * code, the hint is the limit). Undefined when the error is something else.
 */
export function limitFromError(
  error: { message?: string; hint?: string | null } | null | undefined,
  code: string,
): number | undefined {
  if (!error?.message?.includes(code)) return undefined;
  const n = Number(error.hint);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Where an employer goes to raise a limit. */
export const EMPLOYER_PLANS_HREF = "/tariflar?for=employer";
