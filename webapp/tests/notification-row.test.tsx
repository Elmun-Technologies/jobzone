import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  markOne: vi.fn(),
  markAll: vi.fn(),
  push: vi.fn(),
  refreshRouter: vi.fn(),
  refreshSession: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({
    push: mocks.push,
    refresh: mocks.refreshRouter,
  }),
}));

vi.mock("@/components/auth/session-provider", () => ({
  useSession: () => ({ refresh: mocks.refreshSession }),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: mocks.toast,
}));

vi.mock("@/lib/actions/notifications", () => ({
  markNotificationRead: mocks.markOne,
  markAllNotificationsRead: mocks.markAll,
}));

import { MarkAllNotificationsReadButton } from "@/components/account/mark-all-notifications-read-button";
import { NotificationRow } from "@/components/account/notification-row";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("NotificationRow", () => {
  it("waits for markNotificationRead before refreshing informational rows and updates the session badge", async () => {
    let resolveMark!: (value: { ok: boolean }) => void;
    mocks.markOne.mockImplementation(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          resolveMark = resolve;
        }),
    );

    render(
      <ul>
        <NotificationRow
          id="n-system"
          kind="system"
          title="Texnik ishlar"
          body="Tizim yangilanadi"
          meta="04.12.2026 · 10:00"
          unread
          href={null}
        />
      </ul>,
    );

    fireEvent.click(screen.getByRole("button"));
    // Must not call router.refresh() while the DB write is still in flight.
    expect(mocks.refreshRouter).not.toHaveBeenCalled();
    expect(mocks.refreshSession).not.toHaveBeenCalled();

    resolveMark({ ok: true });
    await waitFor(() => {
      expect(mocks.refreshSession).toHaveBeenCalledOnce();
      expect(mocks.refreshRouter).toHaveBeenCalledOnce();
    });
  });

  it("rolls back optimistic read state and shows an error toast if marking an informational row read fails", async () => {
    mocks.markOne.mockResolvedValue({ ok: false });

    const { container } = render(
      <ul>
        <NotificationRow
          id="n-system"
          kind="system"
          title="Texnik ishlar"
          body={null}
          meta="04.12.2026 · 10:00"
          unread
          href={null}
        />
      </ul>,
    );

    expect(container.querySelector(".bg-primary.size-2")).not.toBeNull();
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({
        title: "error",
        variant: "error",
      }),
    );
    expect(mocks.refreshRouter).not.toHaveBeenCalled();
    expect(mocks.refreshSession).not.toHaveBeenCalled();
    // Unread dot is restored after rollback.
    expect(container.querySelector(".bg-primary.size-2")).not.toBeNull();
  });

  it("navigates immediately for linked rows and refreshes the session badge after markNotificationRead succeeds", async () => {
    mocks.markOne.mockResolvedValue({ ok: true });

    render(
      <ul>
        <NotificationRow
          id="n-job"
          kind="job_match"
          title="Payvandchi"
          body="Elmun · Toshkent"
          meta="04.12.2026 · 10:00"
          unread
          href="/jobs/j-1"
        />
      </ul>,
    );

    fireEvent.click(screen.getByRole("button"));
    expect(mocks.push).toHaveBeenCalledWith("/jobs/j-1");
    await waitFor(() => expect(mocks.refreshSession).toHaveBeenCalledOnce());
  });
});

describe("MarkAllNotificationsReadButton", () => {
  it("syncs both the session badge and server list on success, and reports errors on failure", async () => {
    mocks.markAll.mockResolvedValueOnce({ ok: true });
    const { rerender } = render(
      <MarkAllNotificationsReadButton label="Hammasini o'qilgan deb belgilash" />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Hammasini o'qilgan deb belgilash" }),
    );
    await waitFor(() => {
      expect(mocks.refreshSession).toHaveBeenCalledOnce();
      expect(mocks.refreshRouter).toHaveBeenCalledOnce();
    });

    mocks.refreshSession.mockReset();
    mocks.refreshRouter.mockReset();
    mocks.markAll.mockRejectedValueOnce(new Error("offline"));
    rerender(
      <MarkAllNotificationsReadButton label="Hammasini o'qilgan deb belgilash" />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Hammasini o'qilgan deb belgilash" }),
    );
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({
        title: "error",
        variant: "error",
      }),
    );
    expect(mocks.refreshSession).not.toHaveBeenCalled();
    expect(mocks.refreshRouter).not.toHaveBeenCalled();
  });
});
