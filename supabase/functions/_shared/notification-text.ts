// notification-text.ts — renders a notification in the recipient's language.
//
// The in-app clients already do this: the notification triggers store a
// fixed-language string (0005 writes the literal English "Application update"
// / "New message"; invite_candidate() in 0050 writes Uzbek), so both the app
// and the web list re-derive the text from `type` + `data` instead of showing
// the column. Anything the backend sends *outward* — Telegram, FCM push — is
// composed here, where there is no client to do that, so it has to happen
// server-side from `profiles.preferred_locale`.
//
// The same content-vs-copy rule the clients use applies: a saved-search
// alert's title is the vacancy's own name and its body is "Company · City",
// which are content and pass through untouched. Only fixed-language copy is
// replaced.

export type Loc = "uz" | "ru" | "en";

const LOCALES: readonly Loc[] = ["uz", "ru", "en"];

/** profiles.preferred_locale → a locale we have strings for. */
export function normalizeLocale(v: unknown): Loc {
  const code = String(v ?? "").slice(0, 2).toLowerCase();
  return (LOCALES as readonly string[]).includes(code) ? (code as Loc) : "uz";
}

const STRINGS: Record<Loc, Record<string, string>> = {
  uz: {
    applicationTitle: "Ariza holati yangilandi",
    applicationBody: "Arizangiz holati: {status}",
    jobClosedTitle: "Vakansiya yopildi",
    jobClosedBody: "«{title}» endi ariza qabul qilmayapti.",
    jobClosedBodyPlain:
      "Siz ariza topshirgan vakansiya endi ariza qabul qilmayapti.",
    messageTitle: "Yangi xabar",
    newApplicantTitle: "Yangi ariza",
    newApplicantBody: "{name} «{title}» vakansiyasiga ariza topshirdi.",
    newApplicantBodyPlain: "«{title}» vakansiyasiga yangi ariza keldi.",
    candidate: "Nomzod",
    inviteTitle: "Ish taklifi",
    inviteBody: '{company} sizni "{title}" lavozimiga taklif qilmoqda.',
    inviteBodyPlain: "Ish beruvchi sizni ishga taklif qilmoqda.",
    screeningInviteTitle: "Saralash bosqichi",
    screeningInviteBody:
      "«{title}» vakansiyasi uchun qisqa test va suhbatdan oʻting.",
    screeningInviteBodyPlain:
      "Arizangiz boʻyicha qisqa test va suhbatdan oʻting.",
    screeningInviteCta: "Saralashni boshlash",
    screeningStrongTitle: "Kuchli nomzod",
    screeningStrongBody:
      "{name} «{title}» vakansiyasi saralashidan yuqori natija bilan oʻtdi.",
    screeningStrongBodyPlain:
      "«{title}» vakansiyasida nomzod saralashdan yuqori natija bilan oʻtdi.",
    screeningStrongCta: "Natijani koʻrish",
    submitted: "Yuborilgan",
    viewed: "Koʻrilgan",
    shortlisted: "Qisqa roʻyxatda",
    interview: "Suhbat",
    offer: "Taklif",
    rejected: "Rad etilgan",
    hired: "Ishga olindi",
    withdrawn: "Qaytarib olingan",
  },
  ru: {
    applicationTitle: "Статус отклика обновлён",
    applicationBody: "Статус вашего отклика: {status}",
    jobClosedTitle: "Вакансия закрыта",
    jobClosedBody: "«{title}» больше не принимает отклики.",
    jobClosedBodyPlain:
      "Вакансия, на которую вы откликнулись, больше не принимает отклики.",
    messageTitle: "Новое сообщение",
    newApplicantTitle: "Новый отклик",
    newApplicantBody: "{name} откликнулся на вакансию «{title}».",
    newApplicantBodyPlain: "Новый отклик на вакансию «{title}».",
    candidate: "Кандидат",
    inviteTitle: "Приглашение на работу",
    inviteBody: '{company} приглашает вас на должность «{title}».',
    inviteBodyPlain: "Работодатель приглашает вас на работу.",
    screeningInviteTitle: "Этап отбора",
    screeningInviteBody:
      "Пройдите короткий тест и собеседование по вакансии «{title}».",
    screeningInviteBodyPlain:
      "Пройдите короткий тест и собеседование по вашему отклику.",
    screeningInviteCta: "Начать отбор",
    screeningStrongTitle: "Сильный кандидат",
    screeningStrongBody:
      "{name} прошёл отбор по вакансии «{title}» с высоким результатом.",
    screeningStrongBodyPlain:
      "Кандидат прошёл отбор по вакансии «{title}» с высоким результатом.",
    screeningStrongCta: "Посмотреть результат",
    submitted: "Отправлено",
    viewed: "Просмотрено",
    shortlisted: "В шортлисте",
    interview: "Собеседование",
    offer: "Оффер",
    rejected: "Отклонено",
    hired: "Принят",
    withdrawn: "Отозван",
  },
  en: {
    applicationTitle: "Application update",
    applicationBody: "Your application is now: {status}",
    jobClosedTitle: "Vacancy closed",
    jobClosedBody: "“{title}” is no longer accepting applications.",
    jobClosedBodyPlain:
      "A vacancy you applied to is no longer accepting applications.",
    messageTitle: "New message",
    newApplicantTitle: "New application",
    newApplicantBody: "{name} applied for “{title}”.",
    newApplicantBodyPlain: "A new application for “{title}”.",
    candidate: "Candidate",
    inviteTitle: "Job invitation",
    inviteBody: '{company} is inviting you to apply for "{title}".',
    inviteBodyPlain: "An employer is inviting you to apply.",
    screeningInviteTitle: "Screening step",
    screeningInviteBody:
      "Take a short test and interview for “{title}”.",
    screeningInviteBodyPlain:
      "Take a short test and interview for your application.",
    screeningInviteCta: "Start the screening",
    screeningStrongTitle: "Strong candidate",
    screeningStrongBody:
      "{name} passed the screening for “{title}” with a high result.",
    screeningStrongBodyPlain:
      "A candidate passed the screening for “{title}” with a high result.",
    screeningStrongCta: "See the result",
    submitted: "Submitted",
    viewed: "Viewed",
    shortlisted: "Shortlisted",
    interview: "Interview",
    offer: "Offer",
    rejected: "Rejected",
    hired: "Hired",
    withdrawn: "Withdrawn",
  },
};

/** Statuses we have a label for; anything else keeps the stored sentence. */
const STATUSES = new Set([
  "submitted",
  "viewed",
  "shortlisted",
  "interview",
  "offer",
  "rejected",
  "hired",
  "withdrawn",
]);

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
}

export interface NotificationText {
  title: string;
  body: string;
}

/**
 * Which AI screening notice a row is (0125 raises them as `system` rows
 * marked with `event`): the candidate's invitation, or the "strong candidate"
 * note for the vacancy's owner. Null for everything else.
 */
export function screeningEvent(
  type: string,
  data: Record<string, unknown>,
): "invite" | "strong" | null {
  if (type !== "system") return null;
  if (data.event === "screening_invite") return "invite";
  if (data.event === "screening_strong") return "strong";
  return null;
}

/**
 * Where a screening notice leads, as a locale-relative path: the same rule
 * as the web client's screeningNotice().
 */
export function screeningPath(
  event: "invite" | "strong",
  data: Record<string, unknown>,
): string {
  const id = (k: string): string =>
    typeof data[k] === "string" ? encodeURIComponent(data[k] as string) : "";
  const application = id("application_id");
  if (event === "invite") {
    return application
      ? `/account/applications/${application}/screening`
      : "/account/applications";
  }
  const job = id("job_id");
  if (!job) return "/employer";
  return application
    ? `/employer/jobs/${job}/screening/${application}`
    : `/employer/jobs/${job}/screening`;
}

/** The button under a screening notice (email). */
export function screeningCta(locale: Loc, event: "invite" | "strong"): string {
  return STRINGS[locale][
    event === "invite" ? "screeningInviteCta" : "screeningStrongCta"
  ];
}

/** An invitation's job, when the caller looked it up. */
export interface InviteJob {
  company: string;
  title: string;
}

/**
 * The title/body to send outward, in [locale]. Pure — the caller supplies
 * [invite] because an invitation's stored payload carries only `job_id`, and
 * the DB round-trip belongs with the rest of the querying.
 */
export function localizedNotificationText(
  locale: Loc,
  type: string,
  storedTitle: string,
  storedBody: string,
  data: Record<string, unknown>,
  invite?: InviteJob | null,
): NotificationText {
  const s = STRINGS[locale];

  if (type === "application_update") {
    // 0078 notifies active applicants when a vacancy closes, storing the
    // vacancy's title in `body` and `event: 'job_closed'` in `data`.
    if (data.event === "job_closed") {
      const jobTitle = storedBody.trim();
      return {
        title: s.jobClosedTitle,
        body: jobTitle
          ? fill(s.jobClosedBody, { title: jobTitle })
          : s.jobClosedBodyPlain,
      };
    }
    const status = String(data.status ?? "");
    return {
      title: s.applicationTitle,
      // An unrecognised status (one added after this deploy) keeps the
      // server's own sentence rather than rendering a raw placeholder.
      body: STATUSES.has(status)
        ? fill(s.applicationBody, { status: s[status] })
        : storedBody,
    };
  }

  if (type === "new_applicant") {
    // 0102: the trigger stores an Uzbek sentence; the parts it was built from
    // travel in `data`, so every channel can say it in the reader's language.
    const name =
      typeof data.applicant_name === "string" ? data.applicant_name.trim() : "";
    const title =
      typeof data.job_title === "string" ? data.job_title.trim() : "";
    return {
      title: s.newApplicantTitle,
      body: !title
        ? storedBody
        : name
        ? fill(s.newApplicantBody, { name, title })
        : fill(s.newApplicantBodyPlain, { title }),
    };
  }

  if (type === "message") {
    // The body is the message preview — the sender's own words.
    return { title: s.messageTitle, body: storedBody };
  }

  if (type === "job_match" && data.invited === true) {
    const company =
      invite?.company?.trim() ||
      (typeof data.company === "string" ? data.company.trim() : "");
    const title =
      invite?.title?.trim() ||
      (typeof data.title === "string" ? data.title.trim() : "");
    // Without the payload parts (0079) or lookup fallback, the stored Uzbek
    // sentence beats saying nothing — a failed query must never cost the
    // recipient the notification itself.
    return {
      title: s.inviteTitle,
      body: company && title
        ? fill(s.inviteBody, { company, title })
        : storedBody || s.inviteBodyPlain,
    };
  }

  const screening = screeningEvent(type, data);
  if (screening) {
    const title =
      typeof data.job_title === "string" ? data.job_title.trim() : "";
    if (screening === "invite") {
      return {
        title: s.screeningInviteTitle,
        body: title
          ? fill(s.screeningInviteBody, { title })
          : s.screeningInviteBodyPlain,
      };
    }
    const name =
      typeof data.applicant_name === "string" ? data.applicant_name.trim() : "";
    return {
      title: s.screeningStrongTitle,
      // No vacancy name to say: the stored sentence beats a broken one.
      body: !title
        ? storedBody
        : name
        ? fill(s.screeningStrongBody, { name, title })
        : fill(s.screeningStrongBodyPlain, { title }),
    };
  }

  // job_match from a saved-search alert (title = the vacancy's own name,
  // body = "Company · City") and review/system admin copy: content, not copy.
  return { title: storedTitle, body: storedBody };
}
