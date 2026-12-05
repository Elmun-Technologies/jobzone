import { describe, expect, it } from "vitest";

import { notificationEmail } from "../../supabase/functions/_shared/email-templates.ts";
import { localizedNotificationText } from "../../supabase/functions/_shared/notification-text.ts";

const links = {
  site: "https://www.yollla.uz",
  unsubscribeUrl: "https://www.yollla.uz/uz/unsubscribe?token=abc",
  prefsUrl: "https://www.yollla.uz/uz/account/settings",
};

describe("localizedNotificationText", () => {
  it("localizes vacancy-closed application_update notifications in uz, ru and en", () => {
    const data = {
      application_id: "app-1",
      job_id: "job-1",
      event: "job_closed",
    };
    expect(
      localizedNotificationText(
        "uz",
        "application_update",
        "Vakansiya yopildi",
        "Payvandchi",
        data,
      ),
    ).toEqual({
      title: "Vakansiya yopildi",
      body: "«Payvandchi» endi ariza qabul qilmayapti.",
    });

    expect(
      localizedNotificationText(
        "ru",
        "application_update",
        "Vakansiya yopildi",
        "Payvandchi",
        data,
      ),
    ).toEqual({
      title: "Вакансия закрыта",
      body: "«Payvandchi» больше не принимает отклики.",
    });

    expect(
      localizedNotificationText(
        "en",
        "application_update",
        "Vakansiya yopildi",
        "Payvandchi",
        data,
      ),
    ).toEqual({
      title: "Vacancy closed",
      body: "“Payvandchi” is no longer accepting applications.",
    });
  });

  it("falls back cleanly when a vacancy-closed row has an empty title", () => {
    expect(
      localizedNotificationText(
        "ru",
        "application_update",
        "Vakansiya yopildi",
        "   ",
        { event: "job_closed" },
      ),
    ).toEqual({
      title: "Вакансия закрыта",
      body: "Вакансия, на которую вы откликнулись, больше не принимает отклики.",
    });
  });

  it("keeps localizing ordinary application status updates", () => {
    expect(
      localizedNotificationText(
        "ru",
        "application_update",
        "Application update",
        "Your application status changed to shortlisted",
        { status: "shortlisted" },
      ),
    ).toEqual({
      title: "Статус отклика обновлён",
      body: "Статус вашего отклика: В шортлисте",
    });
  });

  it("uses 0079 invitation payload parts directly without requiring an extra lookup", () => {
    expect(
      localizedNotificationText(
        "en",
        "job_match",
        "Ish taklifi",
        'Elmun sizni "Payvandchi" lavozimiga taklif qilmoqda.',
        {
          job_id: "job-1",
          invited: true,
          company: "Elmun",
          title: "Payvandchi",
        },
      ),
    ).toEqual({
      title: "Job invitation",
      body: 'Elmun is inviting you to apply for "Payvandchi".',
    });

    // Pre-0079 fallback still uses the looked-up invite or stored sentence.
    expect(
      localizedNotificationText(
        "ru",
        "job_match",
        "Ish taklifi",
        'Elmun sizni "Payvandchi" lavozimiga taklif qilmoqda.',
        { job_id: "job-1", invited: true },
        { company: "Elmun", title: "Payvandchi" },
      ),
    ).toEqual({
      title: "Приглашение на работу",
      body: "Elmun приглашает вас на должность «Payvandchi».",
    });
  });

  it("leaves saved-search job_match content untouched", () => {
    expect(
      localizedNotificationText(
        "uz",
        "job_match",
        "Ombor mudiri",
        "Elmun · Toshkent",
        { job_id: "job-1", alert: true },
      ),
    ).toEqual({
      title: "Ombor mudiri",
      body: "Elmun · Toshkent",
    });
  });
});

describe("notificationEmail", () => {
  it("uses the vacancy-closed subject and localized body instead of generic status-update copy", () => {
    const mail = notificationEmail(
      "ru",
      "application_update",
      {
        type: "application_update",
        title: "Vakansiya yopildi",
        body: "Сварщик 5 разряда",
        data: {
          application_id: "app-1",
          job_id: "job-1",
          event: "job_closed",
        },
        url: "https://www.yollla.uz/ru/account/applications",
      },
      links,
    );

    expect(mail.subject).toBe("Вакансия закрыта");
    expect(mail.text).toContain("Вакансия закрыта");
    expect(mail.text).toContain(
      "«Сварщик 5 разряда» больше не принимает отклики.",
    );
    expect(mail.html).toContain("scope=application");
  });

  it("keeps the application-updated subject for employer status changes", () => {
    const mail = notificationEmail(
      "en",
      "application_update",
      {
        type: "application_update",
        title: "Application update",
        body: "Your application status changed to interview",
        data: { application_id: "app-1", status: "interview" },
        url: "https://www.yollla.uz/en/account/applications",
      },
      links,
    );

    expect(mail.subject).toBe("Your application was updated");
    expect(mail.text).toContain("Your application is now: Interview");
  });
});
