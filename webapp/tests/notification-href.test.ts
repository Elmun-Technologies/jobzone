import { describe, expect, it } from "vitest";

import {
  inviteParts,
  isJobClosed,
  newApplicantBody,
  notificationHref,
  notificationStatus,
  notificationTitleKey,
  screeningNotice,
  toNotificationKind,
} from "@/lib/notifications";

// The account list and the realtime toast both route through this, so a
// regression here silently breaks deep-links in two places at once.
describe("notificationHref", () => {
  it("deep-links a job match to its vacancy", () => {
    expect(notificationHref("job_match", { job_id: "abc" })).toBe("/jobs/abc");
  });

  it("falls back to the inbox when a message has no conversation", () => {
    expect(notificationHref("message", { conversation_id: "c1" })).toBe(
      "/account/messages/c1",
    );
    expect(notificationHref("message", {})).toBe("/account/messages");
  });

  it("sends application updates to the applications list", () => {
    expect(notificationHref("application_update", {})).toBe(
      "/account/applications",
    );
  });

  it("returns null for rows with nowhere to go", () => {
    expect(notificationHref("system", {})).toBeNull();
    expect(notificationHref("review", {})).toBeNull();
    // A malformed payload must not produce "/jobs/undefined".
    expect(notificationHref("job_match", { job_id: 42 })).toBeNull();
    expect(notificationHref("job_match", {})).toBeNull();
  });
});

// The list page and the toast both localize through these, so a regression
// puts English back in front of an Uzbek-speaking seeker in two places.
describe("notificationTitleKey", () => {
  it("localizes the types whose title the DB stores in English", () => {
    // 0005 writes the literal 'Application update' / 'New message'.
    expect(notificationTitleKey("application_update")).toBe(
      "typeApplicationUpdate",
    );
    expect(
      notificationTitleKey("application_update", { event: "job_closed" }),
    ).toBe("typeJobClosed");
    expect(notificationTitleKey("message")).toBe("typeMessage");
    expect(
      notificationTitleKey("job_match", {
        invited: true,
        company: "Elmun",
        title: "Payvandchi",
      }),
    ).toBe("typeJobInvite");
  });

  it("keeps the stored title where it is content, not copy", () => {
    // job_match's title is the vacancy's own name (0036); review/system are
    // admin-authored broadcast text already written in its final language.
    expect(notificationTitleKey("job_match")).toBeNull();
    expect(notificationTitleKey("review")).toBeNull();
    expect(notificationTitleKey("system")).toBeNull();
  });
});

describe("notificationStatus", () => {
  it("reads the status a application update carries", () => {
    expect(
      notificationStatus("application_update", { status: "shortlisted" }),
    ).toBe("shortlisted");
    expect(
      notificationStatus("application_update", {
        event: "job_closed",
        status: "shortlisted",
      }),
    ).toBeNull();
    expect(isJobClosed({ event: "job_closed" })).toBe(true);
    expect(
      inviteParts("job_match", {
        invited: true,
        company: "Elmun",
        title: "Payvandchi",
      }),
    ).toEqual({ company: "Elmun", title: "Payvandchi" });
  });

  it("keeps the stored body for every other type", () => {
    // A chat message's body is the message preview — never overwrite it.
    expect(notificationStatus("message", { status: "hired" })).toBeNull();
    expect(notificationStatus("job_match", { status: "hired" })).toBeNull();
  });

  it("falls back to the stored body for a status it has no label for", () => {
    // A status added to the DB after this build shipped must not render as a
    // missing-translation error.
    expect(
      notificationStatus("application_update", { status: "teleported" }),
    ).toBeNull();
    expect(notificationStatus("application_update", {})).toBeNull();
    expect(notificationStatus("application_update", { status: 7 })).toBeNull();
  });
});

describe("toNotificationKind", () => {
  it("passes known kinds through", () => {
    expect(toNotificationKind("job_match")).toBe("job_match");
  });

  it("narrows anything unknown to system", () => {
    expect(toNotificationKind("wat")).toBe("system");
    expect(toNotificationKind(null)).toBe("system");
    expect(toNotificationKind(undefined)).toBe("system");
  });
});

describe("new_applicant (0102)", () => {
  const data = {
    application_id: "a1",
    job_id: "j1",
    job_title: "Omborchi",
    applicant_name: "Aziz Karimov",
  };

  it("is a known kind with its own localized title", () => {
    expect(toNotificationKind("new_applicant")).toBe("new_applicant");
    expect(notificationTitleKey("new_applicant", data)).toBe(
      "typeNewApplicant",
    );
  });

  it("opens the vacancy's applicants", () => {
    expect(notificationHref("new_applicant", data)).toBe(
      "/employer/jobs/j1/applicants",
    );
    expect(notificationHref("new_applicant", {})).toBe("/employer");
  });

  it("rebuilds the sentence from the payload in the reader's language", () => {
    expect(newApplicantBody("new_applicant", data)).toEqual({
      key: "bodyNewApplicant",
      values: { name: "Aziz Karimov", title: "Omborchi" },
    });
    expect(
      newApplicantBody("new_applicant", { ...data, applicant_name: null }),
    ).toEqual({ key: "bodyNewApplicantPlain", values: { title: "Omborchi" } });
  });

  it("keeps the stored body without a title, and ignores other kinds", () => {
    expect(newApplicantBody("new_applicant", { job_id: "j1" })).toBeNull();
    expect(newApplicantBody("application_update", data)).toBeNull();
    expect(notificationStatus("new_applicant", { status: "hired" })).toBeNull();
  });
});

// 0125: the AI screening notices are `system` rows marked with `event`.
describe("AI screening notices", () => {
  const invite = {
    event: "screening_invite",
    application_id: "a1",
    job_id: "j1",
    job_title: "Kassir",
  };
  const strong = {
    event: "screening_strong",
    application_id: "a1",
    job_id: "j1",
    job_title: "Kassir",
    applicant_name: "Dilnoza",
  };

  it("takes the candidate to their screening", () => {
    expect(notificationTitleKey("system", invite)).toBe("typeScreeningInvite");
    expect(notificationHref("system", invite)).toBe(
      "/account/applications/a1/screening",
    );
    expect(screeningNotice("system", invite)).toMatchObject({
      bodyKey: "bodyScreeningInvite",
      values: { title: "Kassir" },
    });
    // Without the parts there is still a sentence and somewhere to go.
    expect(
      screeningNotice("system", { event: "screening_invite" }),
    ).toMatchObject({
      bodyKey: "bodyScreeningInvitePlain",
      values: {},
      href: "/account/applications",
    });
  });

  it("takes the employer to the strong candidate's scorecard", () => {
    expect(notificationTitleKey("system", strong)).toBe("typeScreeningStrong");
    expect(notificationHref("system", strong)).toBe(
      "/employer/jobs/j1/screening/a1",
    );
    expect(screeningNotice("system", strong)).toMatchObject({
      bodyKey: "bodyScreeningStrong",
      values: { name: "Dilnoza", title: "Kassir" },
    });
    expect(
      screeningNotice("system", { ...strong, applicant_name: null }),
    ).toMatchObject({
      bodyKey: "bodyScreeningStrongPlain",
      values: { title: "Kassir" },
    });
    expect(
      notificationHref("system", { event: "screening_strong", job_id: "j1" }),
    ).toBe("/employer/jobs/j1/screening");
    expect(notificationHref("system", { event: "screening_strong" })).toBe(
      "/employer",
    );
  });

  it("leaves admin broadcasts and other kinds alone", () => {
    expect(screeningNotice("system", {})).toBeNull();
    expect(screeningNotice("system", { event: "other" })).toBeNull();
    expect(notificationTitleKey("system", {})).toBeNull();
    expect(notificationHref("system", {})).toBeNull();
    // The event name on another kind means nothing.
    expect(screeningNotice("application_update", invite)).toBeNull();
    expect(notificationHref("application_update", invite)).toBe(
      "/account/applications",
    );
  });
});
