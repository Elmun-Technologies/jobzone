import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  getUser: vi.fn(),
  hasSupabase: vi.fn(() => true),
  toggleBookmark: vi.fn(),
  userId: "user-1",
  loadJobs: vi.fn(),
  playSuccess: vi.fn(),
  primeFeedback: vi.fn(),
  track: vi.fn(),
  toggleDismiss: vi.fn(),
  saveSearch: vi.fn(),
  deleteSavedSearch: vi.fn(),
  toast: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  searchParams: new URLSearchParams("q=Haydovchi&city=Toshkent"),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/uz/jobs",
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  useSearchParams: () => mocks.searchParams,
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: mocks.toast,
}));

vi.mock("@/lib/analytics/track", () => ({
  track: mocks.track,
}));
vi.mock("@/lib/sound", () => ({
  primeFeedback: mocks.primeFeedback,
  playSuccess: mocks.playSuccess,
}));
vi.mock("@/components/auth/session-provider", () => ({
  useSession: () => ({ userId: mocks.userId }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({ select: mocks.loadJobs }),
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: mocks.from,
    rpc: mocks.rpc,
    auth: { getUser: mocks.getUser },
  }),
  createPublicClient: () => ({
    from: mocks.from,
  }),
}));

vi.mock("@/lib/data/supabase-env", () => ({
  hasSupabase: mocks.hasSupabase,
}));

vi.mock("@/lib/actions/bookmark", () => ({
  toggleBookmark: mocks.toggleBookmark,
}));

vi.mock("@/lib/actions/dismiss", () => ({
  toggleDismiss: mocks.toggleDismiss,
}));

vi.mock("@/lib/actions/saved-search", () => ({
  saveSearch: mocks.saveSearch,
  deleteSavedSearch: mocks.deleteSavedSearch,
}));

import { DeleteSavedSearchButton } from "@/components/account/delete-saved-search-button";
import { BookmarkButton } from "@/components/jobs/bookmark-button";
import { JobCardActions } from "@/components/jobs/job-card-actions";
import { SavedJobsProvider } from "@/components/jobs/saved-jobs-provider";
import { SaveSearchButton } from "@/components/jobs/save-search-button";
import { getArchivedJobs, getBookmarkedJobs } from "@/lib/data/bookmarks";
import { getRecommendedJobs } from "@/lib/data/jobs";
import { getSavedSearches } from "@/lib/data/saved-searches";

function query(data: unknown, error: unknown = null) {
  const result = { data, error };
  const q = {
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
    order: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (
      resolve: (v: typeof result) => unknown,
      reject: (e: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  q.select.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  q.in.mockReturnValue(q);
  q.order.mockReturnValue(q);
  return q;
}

beforeEach(() => {
  mocks.from.mockReset();
  mocks.rpc.mockReset();
  mocks.toggleBookmark.mockReset();
  mocks.loadJobs.mockReset();
  mocks.userId = "user-1";
  mocks.playSuccess.mockReset();
  mocks.primeFeedback.mockReset();
  mocks.track.mockReset();
  mocks.toggleDismiss.mockReset();
  mocks.saveSearch.mockReset();
  mocks.deleteSavedSearch.mockReset();
  mocks.toast.mockReset();
  mocks.refresh.mockReset();
  mocks.push.mockReset();
  mocks.searchParams = new URLSearchParams("q=Haydovchi&city=Toshkent");
  mocks.hasSupabase.mockReturnValue(true);
  mocks.getUser.mockResolvedValue({
    data: { user: { id: "user-1" } },
    error: null,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("bookmarks, archived jobs, saved searches & recommended reads", () => {
  it("queries dismissed_at (not created_at) in getArchivedJobs and preserves newest-dismissed order", async () => {
    const dismissedQ = query([
      { job_id: "job-2", dismissed_at: "2026-12-04T11:00:00Z" },
      { job_id: "job-1", dismissed_at: "2026-12-04T10:00:00Z" },
    ]);
    const feedQ = query([
      { id: "job-1", title: "Birinchi", status: "open", company_name: "A" },
      { id: "job-2", title: "Ikkinchi", status: "open", company_name: "B" },
    ]);
    mocks.from.mockReturnValueOnce(dismissedQ).mockReturnValueOnce(feedQ);

    const jobs = await getArchivedJobs();
    expect(dismissedQ.select).toHaveBeenCalledWith("job_id, dismissed_at");
    expect(dismissedQ.order).toHaveBeenCalledWith("dismissed_at", {
      ascending: false,
    });
    expect(jobs.map((j) => j.id)).toEqual(["job-2", "job-1"]);
  });

  it("propagates backend errors instead of faking empty lists", async () => {
    mocks.from.mockReturnValueOnce(query(null, { message: "db down" }));
    await expect(getBookmarkedJobs()).rejects.toThrow("Bookmarks unavailable");

    mocks.from.mockReturnValueOnce(query(null, { message: "db down" }));
    await expect(getArchivedJobs()).rejects.toThrow(
      "Archived jobs unavailable",
    );

    mocks.from.mockReturnValueOnce(query(null, { message: "db down" }));
    await expect(getSavedSearches()).rejects.toThrow(
      "Saved searches unavailable",
    );

    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "rpc down" },
    });
    await expect(getRecommendedJobs()).rejects.toThrow(
      "Recommended jobs unavailable",
    );
  });
});

describe("BookmarkButton, JobCardActions, SaveSearchButton & DeleteSavedSearchButton", () => {
  it("rolls back optimistic bookmark/archive toggles and toasts when server actions reject", async () => {
    mocks.toggleBookmark.mockRejectedValueOnce(new Error("offline"));
    render(<BookmarkButton jobId="job-1" initial={false} />);
    const btn = screen.getByRole("button");
    fireEvent.click(btn);
    await waitFor(() => {
      expect(mocks.toast).toHaveBeenCalledWith({
        title: "error",
        variant: "error",
      });
      expect(btn).toHaveAttribute("aria-pressed", "false");
    });

    mocks.toast.mockReset();
    mocks.toggleDismiss.mockResolvedValueOnce({ dismissed: false });
    render(<JobCardActions jobId="job-2" initialDismissed />);
    fireEvent.click(screen.getByRole("button", { name: "dismissed" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce());
  });

  it("shares a confirmed save with the detail button even when hydration arrives late", async () => {
    let resolve!: (result: { data: { id: string }[] }) => void;
    mocks.loadJobs.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    mocks.toggleBookmark.mockResolvedValueOnce({ saved: true });
    const tree = () => (
      <SavedJobsProvider>
        <JobCardActions jobId="job" />
        <BookmarkButton jobId="job" initial={false} />
      </SavedJobsProvider>
    );
    const { rerender } = render(tree());
    await waitFor(() => expect(mocks.loadJobs).toHaveBeenCalledOnce());
    fireEvent.click(screen.getAllByRole("button", { name: "save" })[0]);
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "saved" })).toHaveLength(2),
    );
    await act(async () => resolve({ data: [] }));
    expect(screen.getAllByRole("button", { name: "saved" })).toHaveLength(2);
    expect(mocks.track).toHaveBeenCalledWith("bookmark_added", {
      job_id: "job",
    });
    expect(mocks.playSuccess).toHaveBeenCalledWith("save");
    mocks.userId = "user-2";
    mocks.loadJobs.mockResolvedValueOnce({ data: [] });
    rerender(tree());
    await waitFor(() => expect(mocks.loadJobs).toHaveBeenCalledTimes(2));
    expect(screen.getAllByRole("button", { name: "save" })).toHaveLength(2);
    expect(mocks.track).toHaveBeenCalledOnce();
    expect(mocks.playSuccess).toHaveBeenCalledOnce();
  });

  it("never celebrates a stale, failed or removed bookmark", async () => {
    mocks.toggleBookmark
      .mockResolvedValueOnce({ saved: true, unchanged: true })
      .mockResolvedValueOnce({ saved: false })
      .mockRejectedValueOnce(new Error("offline"));
    render(<BookmarkButton jobId="job" initial={false} />);
    const button = screen.getByRole("button");
    for (const saved of [true, false, false]) {
      fireEvent.click(button);
      await waitFor(() => expect(button).toBeEnabled());
      expect(button).toHaveAttribute("aria-pressed", String(saved));
      expect(button.querySelector("svg")).not.toHaveClass("tap-pop");
    }
    expect(mocks.playSuccess).not.toHaveBeenCalled();
    expect(mocks.track).not.toHaveBeenCalled();
  });

  it("notifies the feed after a successful archive only", async () => {
    const listener = vi.fn();
    window.addEventListener("yolla:dismiss", listener);
    try {
      mocks.toggleDismiss
        .mockResolvedValueOnce({ dismissed: false, error: true })
        .mockResolvedValueOnce({ dismissed: true });
      render(<JobCardActions jobId="job" />);
      const dismiss = screen.getByRole("button", { name: "dismiss" });
      await act(async () => {
        fireEvent.click(dismiss);
      });
      expect(mocks.toast).toHaveBeenCalledOnce();
      expect(listener).not.toHaveBeenCalled();
      expect(dismiss).toBeEnabled();
      await act(async () => {
        fireEvent.click(dismiss);
      });
      expect(listener).toHaveBeenCalledOnce();
      expect(listener.mock.calls[0][0].detail).toEqual({
        jobId: "job",
        dismissed: true,
      });
    } finally {
      window.removeEventListener("yolla:dismiss", listener);
    }
  });

  it("re-arms SaveSearchButton when filters change and reports save/delete failures", async () => {
    mocks.saveSearch.mockResolvedValueOnce({ ok: true });
    const { rerender } = render(<SaveSearchButton />);

    const saveBtn = screen.getByRole("button", { name: "save" });
    fireEvent.click(saveBtn);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "saved" })).toBeDisabled(),
    );

    // Changing the URL query re-arms the button for the new search!
    mocks.searchParams = new URLSearchParams("q=Oshpaz&city=Samarqand");
    rerender(<SaveSearchButton />);
    const rearmed = screen.getByRole("button", { name: "save" });
    expect(rearmed).not.toBeDisabled();

    mocks.saveSearch.mockResolvedValueOnce({ error: true });
    fireEvent.click(rearmed);
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({
        title: "error",
        variant: "error",
      }),
    );

    expect(mocks.playSuccess).toHaveBeenCalledOnce();
    expect(mocks.track).toHaveBeenCalledOnce();
    expect(mocks.track).toHaveBeenCalledWith("saved_search_created", {
      has_query: true,
      has_category: false,
      has_city: true,
    });
    mocks.toast.mockReset();
    mocks.deleteSavedSearch.mockResolvedValueOnce({ ok: false });
    render(<DeleteSavedSearchButton id="ss-1" />);
    fireEvent.click(screen.getByRole("button", { name: "delete" }));
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({
        title: "error",
        variant: "error",
      }),
    );
  });
});
