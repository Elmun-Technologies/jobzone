import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CookieSettingsButton } from "@/components/consent/cookie-settings-button";
import { FirstVisitShell } from "@/components/layout/first-visit-shell";
import { minimalError } from "@/lib/analytics/error-report";
import { currentPage, publicMetric, publicPage } from "@/lib/analytics/privacy";
import { onPublicEvent, track } from "@/lib/analytics/track";
import { analyticsAllowed, readConsent, saveConsent } from "@/lib/consent";

vi.mock("next/navigation", () => ({ usePathname: () => location.pathname }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/i18n/navigation", () => ({ Link: "a" }));
vi.mock("@/lib/locale-choice", () => ({
  shouldAskLanguage: () => false,
  LOCALE_CHOICE_COOKIE: "lang",
}));
vi.mock("@/components/layout/language-sheet", () => ({
  LanguageSheet: () => null,
}));
vi.mock("@/components/site-config/site-config-provider", () => ({
  useSiteConfig: () => ({
    gaId: "G-ABC123",
    metrikaId: "12345",
    metaPixelId: "12345678901",
  }),
}));
vi.mock("@vercel/analytics/react", () => ({
  Analytics: () => <span>analytics</span>,
}));
vi.mock("@vercel/speed-insights/react", () => ({
  SpeedInsights: () => <span>speed</span>,
}));

const request = vi.fn<typeof fetch>();
function shell() {
  return render(
    <>
      <FirstVisitShell locale="uz" />
      <CookieSettingsButton />
    </>,
  );
}
beforeEach(() => {
  history.replaceState(null, "", "/uz/jobs?q=secret#token");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_demo");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://metrics.example");
  request.mockReset().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  saveConsent(null);
  localStorage.clear();
  history.replaceState(null, "", "/");
});

describe("optional browser telemetry", () => {
  it("requires affirmative cookie consent, even with an old storage grant", () => {
    localStorage.setItem("yolla_consent", "granted");
    shell();
    expect(screen.queryByTitle("Analytics")).toBeNull();
    expect(screen.queryByText("speed")).toBeNull();
    fireEvent.click(screen.getByText("reject"));
    expect(readConsent()).toBe("denied");
    track("search_performed");
    expect(request).not.toHaveBeenCalled();
    expect(screen.queryByText("analytics")).toBeNull();
  });

  it("isolates counters, minimizes events and revokes immediately from the footer", () => {
    shell();
    fireEvent.click(screen.getByText("accept"));
    expect(readConsent()).toBe("granted");
    const frame = screen.getByTitle("Analytics") as HTMLIFrameElement;
    expect(frame).toHaveAttribute("sandbox", "allow-scripts");
    expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(frame).toHaveAttribute("src", "/analytics-frame.html");
    const send = vi
      .spyOn(frame.contentWindow!, "postMessage")
      .mockImplementation(() => {});
    fireEvent.load(frame);
    expect(send).toHaveBeenCalledWith(
      { ga: "G-ABC123", ym: "12345", route: "/jobs" },
      "*",
    );
    expect(screen.getByText("speed")).toBeInTheDocument();
    track("job_view", { job_id: "secret", city: "secret", salary_max: 123456 });
    expect(send).toHaveBeenLastCalledWith({ name: "job_view", props: {} }, "*");
    const [, options] = request.mock.calls.at(-1)!;
    expect(options).toMatchObject({
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    expect(String(options?.body)).not.toMatch(
      /secret|token|job_id|salary|city/,
    );
    expect(JSON.parse(String(options?.body))).toMatchObject({
      event: "job_view",
      properties: {
        route: "/jobs",
        $geoip_disable: true,
        $process_person_profile: false,
      },
    });
    localStorage.setItem("ph_demo_posthog", "old");
    localStorage.setItem("theme", "dark");
    document.cookie = "_ga=old; Path=/";
    fireEvent.click(screen.getByText("settings"));
    expect(options?.signal?.aborted).toBe(true);
    expect(localStorage.getItem("ph_demo_posthog")).toBeNull();
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(document.cookie).not.toContain("_ga=");
    expect(screen.queryByTitle("Analytics")).toBeNull();
    expect(screen.queryByText("speed")).toBeNull();
    expect(screen.getByText("reject")).toBeInTheDocument();
    expect(publicMetric({ type: "pageview", url: location.href })).toBeNull();
    request.mockClear();
    track("job_view");
    expect(request).not.toHaveBeenCalled();
  });

  it("rechecks each dispatch and removes the frame on cross-tab withdrawal", () => {
    saveConsent("granted");
    shell();
    expect(screen.getByTitle("Analytics")).toBeInTheDocument();
    request.mockClear();
    document.cookie = "yolla_consent=denied; Path=/";
    track("job_view");
    expect(request).not.toHaveBeenCalled();
    act(() =>
      window.dispatchEvent(
        new StorageEvent("storage", { key: "yolla_consent" }),
      ),
    );
    expect(screen.queryByTitle("Analytics")).toBeNull();
  });

  it.each([
    "/uz/account",
    "/en/admin",
    "/ru/employer/jobs",
    "/sign-up",
    "/reset-password",
    "/resumes/123",
    "/uz/jobs/123/apply",
    "/en/unknown",
  ])("never starts on %s", (path) => {
    saveConsent("granted");
    history.replaceState(null, "", path);
    shell();
    expect(screen.queryByTitle("Analytics")).toBeNull();
    expect(screen.queryByText("analytics")).toBeNull();
    expect(currentPage()).toBeNull();
    track("job_view");
    expect(request).not.toHaveBeenCalled();
  });

  it("drops IDs, URLs, titles and any event from a stale private route", () => {
    saveConsent("granted");
    const path = "/uz/jobs/12345678-1234-1234-abcd-123456789abc";
    history.replaceState(null, "", path + "?near=41.2,60.3#secret");
    expect(publicPage(path)).toBe("/jobs/detail");
    expect(publicMetric({ type: "vital", url: location.href })).toEqual({
      type: "vital",
      url: location.origin + "/jobs/detail",
      route: "/jobs/detail",
    });
    expect(
      publicMetric({ type: "pageview", url: "/account?email=secret" }),
    ).toBeNull();
    const send = vi.fn();
    const off = onPublicEvent(send);
    try {
      track("search_performed", {
        has_query: true,
        has_city: "secret",
        q: "secret",
      });
      track("wallet_topup_pending", { amount_uzs: 1000 });
      track("discovery_open", { surface: "secret", position: 123456789 });
      expect(send.mock.calls).toEqual([
        ["search_performed", { has_query: true }],
        ["discovery_open", {}],
      ]);
    } finally {
      off();
    }
  });

  it.each([{ doNotTrack: "1" }, { globalPrivacyControl: true }])(
    "respects privacy signals %j",
    (signal) => {
      saveConsent("granted");
      vi.stubGlobal("navigator", signal);
      expect(analyticsAllowed()).toBe(false);
    },
  );

  it("can dismiss the banner and reopen settings even when cookies cannot be written", () => {
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    shell();
    fireEvent.click(screen.getByText("reject"));
    expect(screen.queryByText("reject")).toBeNull();
    fireEvent.click(screen.getByText("settings"));
    fireEvent.click(screen.getByText("accept"));
    expect(request).not.toHaveBeenCalled();
    expect(analyticsAllowed()).toBe(false);
  });

  it("fails closed when cookies are inaccessible", () => {
    vi.spyOn(document, "cookie", "get").mockImplementation(() => {
      throw Error("blocked");
    });
    expect(readConsent()).toBeNull();
    expect(analyticsAllowed()).toBe(false);
  });
});

it("sends only the error class and bundle coordinates, never request data or arbitrary extras", async () => {
  const hint = { attachments: [{ filename: "secret", data: "secret" }] };
  const event = await minimalError(
    {
      type: undefined,
      user: { email: "secret" },
      message: "secret",
      request: { url: "/account?secret", headers: { Cookie: "secret" } },
      extra: { contact: "secret" },
      transaction: "/secret",
      breadcrumbs: [{ message: "secret" }],
      exception: {
        values: [
          {
            type: "TypeError",
            value: "secret",
            stacktrace: {
              frames: [
                {
                  lineno: 41,
                  filename:
                    "https://host/_next/static/chunks/ab12cd34.js?secret",
                  function: "secret",
                  context_line: "secret",
                },
                { filename: "/secret" },
              ],
            },
          },
        ],
      },
    },
    hint,
  );
  expect(hint.attachments).toEqual([]);
  expect(JSON.stringify(event)).not.toContain("secret");
  expect(event?.exception?.values?.[0]?.stacktrace?.frames?.[0]).toMatchObject({
    filename: "app:///chunks/ab12cd34.js",
    lineno: 41,
  });
  expect(
    await minimalError({ type: undefined, message: "secret" }, {}),
  ).toBeNull();
});

it("does not activate browser Sentry before consent or after withdrawal during loading", async () => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@reports.example/1");
  const init = vi.fn();
  const captureException = vi.fn();
  vi.doMock("@sentry/nextjs", () => ({ init, captureException }));
  const listener = vi
    .spyOn(window, "addEventListener")
    .mockImplementation(() => {});
  await import("@/instrumentation-client");
  const report = listener.mock.calls.find(
    ([name]) => name === "error",
  )?.[1] as EventListener;
  listener.mockRestore();
  const error = new ErrorEvent("error", { error: new TypeError("secret") });
  report(error);
  await vi.dynamicImportSettled();
  expect(init).not.toHaveBeenCalled();
  saveConsent("granted");
  report(error);
  saveConsent(null);
  await vi.dynamicImportSettled();
  expect(init).not.toHaveBeenCalled();
  saveConsent("granted");
  report(error);
  await vi.dynamicImportSettled();
  expect(init).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      defaultIntegrations: false,
      sendDefaultPii: false,
      sendClientReports: false,
      transportOptions: {
        fetchOptions: { credentials: "omit", referrerPolicy: "no-referrer" },
      },
    }),
  );
  expect(captureException).toHaveBeenCalledOnce();
  const { beforeSend } = init.mock.calls[0][0];
  const payload = {
    exception: { values: [{ type: "TypeError", value: "secret" }] },
  };
  history.replaceState(null, "", "/uz/account");
  expect(beforeSend(payload, {})).toBeNull();
  history.replaceState(null, "", "/uz/jobs");
  saveConsent("denied");
  expect(beforeSend(payload, {})).toBeNull();
  vi.doUnmock("@sentry/nextjs");
});
