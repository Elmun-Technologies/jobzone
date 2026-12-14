/**
 * Notification shape + routing, shared by the server reader
 * (`lib/data/notifications.ts`), the account list and the realtime toast
 * listener. Deliberately free of `server-only` so client components can import
 * it — the listener needs the same deep-link rules the list page uses, and two
 * copies would drift.
 */

export type NotificationKind =
  | "job_match"
  | "message"
  | "application_update"
  | "new_applicant"
  | "review"
  | "system";

const KINDS: readonly NotificationKind[] = [
  "job_match",
  "message",
  "application_update",
  "new_applicant",
  "review",
  "system",
];

/** Narrow an unknown `type` column to a known kind; anything else is system. */
export function toNotificationKind(v: unknown): NotificationKind {
  return KINDS.includes(v as NotificationKind)
    ? (v as NotificationKind)
    : "system";
}

/**
 * Where a notification leads, as a locale-relative path — `job_match`
 * deep-links to the vacancy, completing the saved-search alert loop on the web.
 * Returns null for informational rows that have nowhere to go.
 */
/**
 * Message key under `notifications.` for a localized title, or null when the
 * stored title is real content that has to be shown exactly as written.
 *
 * The triggers that raise these rows store a fixed-language title — 0005 writes
 * the literal English "Application update" and "New message" — so rendering the
 * column verbatim showed an Uzbek-speaking seeker English at the one moment
 * that matters most to them. The mobile app has re-derived both from the type
 * since it shipped (`notification_display.dart`); this is the same rule.
 *
 * `job_match` is left alone on purpose: its title is the vacancy's own name
 * (0036), which is content, not copy. `review`/`system` carry admin-authored
 * broadcast text that is already written in the language it should appear in.
 */
export function notificationTitleKey(
  kind: NotificationKind,
  data: Record<string, unknown> = {},
): string | null {
  switch (kind) {
    case "application_update":
      // A vacancy closing is not a decision on the application, so it gets its
      // own heading rather than the generic "your application changed".
      return isJobClosed(data) ? "typeJobClosed" : "typeApplicationUpdate";
    case "message":
      return "typeMessage";
    case "new_applicant":
      // 0102 stores an Uzbek title; the employer reads it in their language.
      return "typeNewApplicant";
    case "job_match":
      // An invitation is an employer addressing this person directly, not the
      // saved-search alert job_match otherwise means — and 0050 wrote its
      // heading in Uzbek only.
      return inviteParts(kind, data) ? "typeJobInvite" : null;
    default:
      // 0125 raises the AI screening notices as `system` rows marked with
      // `event`; anything else under `system` is admin-written content.
      return screeningNotice(kind, data)?.titleKey ?? null;
  }
}

/**
 * An AI screening notice (0125), as message keys and their values: the
 * invitation a candidate gets when a screening opens for their application,
 * and the "strong candidate" note the vacancy's owner gets. The trigger
 * stores an Uzbek sentence and the parts it was built from, so the sentence is
 * rebuilt here in the reader's language. Null for every other row.
 */
export function screeningNotice(
  kind: NotificationKind,
  data: Record<string, unknown>,
): {
  titleKey: "typeScreeningInvite" | "typeScreeningStrong";
  bodyKey:
    | "bodyScreeningInvite"
    | "bodyScreeningInvitePlain"
    | "bodyScreeningStrong"
    | "bodyScreeningStrongPlain";
  values: Record<string, string>;
  href: string;
} | null {
  if (kind !== "system") return null;
  const str = (k: string): string =>
    typeof data[k] === "string" ? (data[k] as string).trim() : "";
  const application = str("application_id");
  const title = str("job_title");
  if (data.event === "screening_invite") {
    return {
      titleKey: "typeScreeningInvite",
      bodyKey: title ? "bodyScreeningInvite" : "bodyScreeningInvitePlain",
      values: title ? { title } : {},
      href: application
        ? `/account/applications/${application}/screening`
        : "/account/applications",
    };
  }
  if (data.event === "screening_strong") {
    const job = str("job_id");
    const name = str("applicant_name");
    return {
      titleKey: "typeScreeningStrong",
      bodyKey: name ? "bodyScreeningStrong" : "bodyScreeningStrongPlain",
      values: name ? { name, title } : { title },
      href: !job
        ? "/employer"
        : application
          ? `/employer/jobs/${job}/screening/${application}`
          : `/employer/jobs/${job}/screening`,
    };
  }
  return null;
}

/**
 * Whether this row is the "the vacancy you applied to was closed" notice
 * raised by 0078, rather than an ordinary status change.
 *
 * The trigger writes the vacancy's title as the body and marks the row with
 * `event`, precisely so the sentence around that title can be written in the
 * reader's language here instead of being fixed in SQL.
 */
export function isJobClosed(data: Record<string, unknown>): boolean {
  return data.event === "job_closed";
}

/**
 * The company and role an invitation names, when the payload carries them
 * (0079). Null for a `job_match` that is a saved-search alert rather than an
 * invitation, and for invitations written before 0079 — those keep the Uzbek
 * sentence invite_candidate() stored, which is what they show today.
 */
export function inviteParts(
  kind: NotificationKind,
  data: Record<string, unknown>,
): { company: string; title: string } | null {
  if (kind !== "job_match" || data.invited !== true) return null;
  const { company, title } = data;
  return typeof company === "string" &&
    company &&
    typeof title === "string" &&
    title
    ? { company, title }
    : null;
}

/**
 * The body of a `new_applicant` row (0102) as a message key and its values —
 * the trigger stores an Uzbek sentence, plus the applicant's name and the
 * vacancy's title in `data` so the sentence can be rebuilt here. Null keeps
 * the stored body (a row without a title to name).
 */
export function newApplicantBody(
  kind: NotificationKind,
  data: Record<string, unknown>,
):
  | { key: "bodyNewApplicant"; values: { name: string; title: string } }
  | { key: "bodyNewApplicantPlain"; values: { title: string } }
  | null {
  if (kind !== "new_applicant") return null;
  const title = typeof data.job_title === "string" ? data.job_title.trim() : "";
  if (!title) return null;
  const name =
    typeof data.applicant_name === "string" ? data.applicant_name.trim() : "";
  return name
    ? { key: "bodyNewApplicant", values: { name, title } }
    : { key: "bodyNewApplicantPlain", values: { title } };
}

/** Statuses `applications.status.*` has a label for (mirrors the DB enum). */
const APPLICATION_STATUSES: readonly string[] = [
  "submitted",
  "viewed",
  "shortlisted",
  "interview",
  "offer",
  "rejected",
  "hired",
  "withdrawn",
];

/**
 * The status an `application_update` row carries, when it is one the UI can
 * label. Null means "keep the stored body" — for a chat message that is the
 * message preview, and for an unrecognised status the server sentence is still
 * better than nothing.
 *
 * notify_application_status() (0005) always writes `data.status`, so the null
 * branch is the guard against a future status the web build predates.
 */
export function notificationStatus(
  kind: NotificationKind,
  data: Record<string, unknown>,
): string | null {
  // A close notice carries no status — its body is the vacancy's title.
  if (kind !== "application_update" || isJobClosed(data)) return null;
  const status = data.status;
  return typeof status === "string" && APPLICATION_STATUSES.includes(status)
    ? status
    : null;
}

export function notificationHref(
  kind: NotificationKind,
  data: Record<string, unknown>,
): string | null {
  const str = (k: string): string | null => {
    const v = data[k];
    return typeof v === "string" && v ? v : null;
  };
  switch (kind) {
    case "job_match": {
      const id = str("job_id");
      return id ? `/jobs/${id}` : null;
    }
    case "message": {
      const id = str("conversation_id");
      return id ? `/account/messages/${id}` : "/account/messages";
    }
    case "application_update":
      return "/account/applications";
    case "new_applicant": {
      const id = str("job_id");
      return id ? `/employer/jobs/${id}/applicants` : "/employer";
    }
    default:
      return screeningNotice(kind, data)?.href ?? null;
  }
}
