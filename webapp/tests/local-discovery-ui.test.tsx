import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DiscoveryProvider,
  useDiscovery,
  useDiscoveryTitles,
} from "@/components/home/discovery";
import { toJob } from "@/lib/data/mappers";
import type { LocalArea } from "@/lib/local-area";

const capital: LocalArea = {
  region: "Toshkent shahri",
  district: "Chilonzor",
  lat: 41.29,
  lng: 69.21,
};
const west: LocalArea = {
  region: "Buxoro",
  district: null,
  lat: null,
  lng: null,
};
let area: LocalArea | null;
let signedIn: boolean | null;
const request = vi.fn();
const exclude = vi.fn();
const sample = vi.fn();
/** Any chain of filters, ending in the rows [sample] gives. */
function slice() {
  const query: unknown = new Proxy(
    {},
    { get: (_t, name) => (name === "limit" ? () => sample() : () => query) },
  );
  return query;
}
vi.mock("@/lib/home-point", () => ({ useHomePoint: () => ({ point: null }) }));
vi.mock("@/components/auth/session-provider", () => ({
  useSession: () => ({ signedIn, userId: signedIn ? "user" : null }),
}));
vi.mock("@/lib/use-local-area", () => ({ useLocalArea: () => ({ area }) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    rpc: (name: string, args: unknown) => ({
      select: () => ({
        eq: () => ({
          or: (filter: string) => {
            expect(filter).toBe("salary_period.neq.day,salary_period.is.null");
            return {
              limit: (count: number) => ({
                abortSignal: (signal: AbortSignal) =>
                  request(name, args, count, signal),
              }),
            };
          },
        }),
      }),
    }),
    from: (table: string) =>
      table === "job_feed"
        ? slice()
        : {
            select: () => ({
              eq: () => ({
                in: (_key: string, ids: string[]) => exclude(table, ids),
              }),
            }),
          },
  }),
}));
vi.mock("@/lib/analytics/track", () => ({ track: vi.fn() }));

const national = [
  toJob({ id: "national", title: "Static job", region: "Andijon" }),
];
function Cards() {
  const { hero, grid, refresh, scene } = useDiscovery();
  const titles = useDiscoveryTitles([]);
  return (
    <>
      <output data-testid="scene">{scene}</output>
      <section data-testid="picks">
        {hero
          .concat(grid)
          .map((j) => j.id)
          .join(",")}
      </section>
      <section data-testid="suggestions">{titles.join(",")}</section>
      <button onClick={() => refresh("hero")}>Rotate</button>
    </>
  );
}
function page() {
  return (
    <DiscoveryProvider jobs={national}>
      <Cards />
    </DiscoveryProvider>
  );
}
beforeEach(() => {
  area = capital;
  signedIn = true;
  request.mockReset();
  exclude.mockReset().mockResolvedValue({ data: [] });
  sample.mockReset().mockResolvedValue({ data: [] });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("regional home pool", () => {
  it("waits for the shared session before fetching a regional pool only once", async () => {
    signedIn = null;
    request.mockResolvedValue({ data: [{ id: "job", title: "Nearby" }] });
    const { rerender } = render(page());
    expect(request).not.toHaveBeenCalled();
    signedIn = true;
    rerender(page());
    await waitFor(() =>
      expect(screen.getByTestId("suggestions")).toHaveTextContent("Nearby"),
    );
    expect(request).toHaveBeenCalledTimes(1);
    expect(exclude).toHaveBeenCalledTimes(2);
  });
  it("keeps national HTML until regional exclusions resolve and never displays archived or applied cards", async () => {
    const archived = Promise.withResolvers<{ data: { job_id: string }[] }>();
    request.mockResolvedValue({
      data: [
        { id: "remote", title: "Remote", region: "Andijon" },
        {
          id: "new",
          title: "Nearby teacher",
          region: capital.region,
          district: capital.district,
        },
        { id: "archived", title: "Hidden vacancy", region: capital.region },
        { id: "applied", title: "Already applied", region: capital.region },
        { id: "expired", title: "Expired", expires_at: "2001-01-01T00:00:00Z" },
      ],
    });
    exclude.mockImplementation((table) =>
      table === "applications"
        ? { data: [{ job_id: "applied" }] }
        : archived.promise,
    );
    render(page());
    await waitFor(() => expect(exclude).toHaveBeenCalledTimes(2));
    expect(request).toHaveBeenCalledWith(
      "local_job_feed",
      {
        p_region: capital.region,
        p_district: capital.district,
        p_lat: capital.lat,
        p_lng: capital.lng,
      },
      48,
      expect.any(AbortSignal),
    );
    expect(screen.getByTestId("suggestions")).toHaveTextContent("Static job");
    await act(async () => archived.resolve({ data: [{ job_id: "archived" }] }));
    expect(screen.getByTestId("suggestions").textContent).toBe(
      "Remote,Nearby teacher",
    );
    expect(
      screen.getByTestId("picks").textContent?.split(",").slice(0, 2),
    ).toEqual(["new", "remote"]);
    expect(screen.getByTestId("scene")).toHaveTextContent("0");
    fireEvent.click(screen.getByText("Rotate"));
    expect(screen.getByTestId("scene")).toHaveTextContent("1");
    expect(screen.getByTestId("picks").textContent?.split(",")[0]).toBe("new");
    expect(request).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(localStorage)).not.toContain(capital.region);
    act(() => {
      window.dispatchEvent(
        new CustomEvent("yolla:dismiss", {
          detail: { jobId: "new", dismissed: true },
        }),
      );
    });
    expect(screen.getByTestId("suggestions").textContent).toBe("Remote");
  });
  it("ignores stale requests, updates when the area changes and restores the public feed on reset", async () => {
    signedIn = false;
    const pending = Promise.withResolvers<{
      data: { id: string; title: string }[];
    }>();
    request.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({
      data: [{ id: "west", title: "Western job", region: west.region }],
    });
    const { rerender } = render(page());
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    const signal = request.mock.calls[0][3] as AbortSignal;
    area = west;
    rerender(page());
    await waitFor(() =>
      expect(screen.getByTestId("suggestions")).toHaveTextContent(
        "Western job",
      ),
    );
    expect(signal.aborted).toBe(true);
    await act(async () =>
      pending.resolve({ data: [{ id: "stale", title: "Stale job" }] }),
    );
    expect(screen.getByTestId("suggestions")).toHaveTextContent("Western job");
    area = null;
    rerender(page());
    await waitFor(() =>
      expect(screen.getByTestId("suggestions")).toHaveTextContent("Static job"),
    );
    expect(request).toHaveBeenCalledTimes(2);
    expect(exclude).not.toHaveBeenCalled();
  });
  it("keeps the national pool during an RPC outage", async () => {
    request.mockRejectedValue(new Error("unavailable"));
    render(page());
    await waitFor(() => expect(exclude).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("suggestions")).toHaveTextContent("Static job");
  });
  it("draws a stranger's page from the whole feed, not only the newest", async () => {
    area = null;
    signedIn = false;
    sample.mockResolvedValue({
      data: [{ id: "older", title: "Posted last week" }],
    });
    render(page());
    await waitFor(() =>
      expect(screen.getByTestId("picks")).toHaveTextContent("older"),
    );
    expect(sample).toHaveBeenCalledTimes(2);
  });
});
