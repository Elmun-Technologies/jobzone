import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createJob: vi.fn(),
  updateJob: vi.fn(),
  track: vi.fn(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () =>
    Object.assign((key: string) => key, { has: () => true }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/actions/employer", () => actions);
vi.mock("@/lib/actions/ai-content", () => ({ generateJobContent: vi.fn() }));
vi.mock("@/lib/analytics/track", () => ({ track: actions.track }));
vi.mock("@/components/map/location-picker", () => ({
  LocationPicker: () => null,
}));

import { PostJobForm } from "@/components/employer/post-job-form";

afterEach(() => cleanup());
beforeEach(() => {
  sessionStorage.clear();
  actions.createJob.mockReset().mockResolvedValue({ error: "unknown" });
  actions.updateJob.mockReset().mockResolvedValue({ error: "unknown" });
});

describe("job form failure", () => {
  it("preserves the submitted draft across repeated errors", async () => {
    const { container } = render(
      <PostJobForm companyId="company" categories={[]} paymentDue={false} />,
    );
    const input = (name: string) =>
      container.querySelector(`[name="${name}"]`) as HTMLInputElement;
    fireEvent.change(input("title"), { target: { value: "Driver" } });
    fireEvent.change(input("description"), {
      target: { value: "Important details" },
    });
    fireEvent.change(input("salaryMin"), { target: { value: "5000000" } });
    fireEvent.click(input("nightShift"));
    for (let i = 0; i < 4; i++)
      fireEvent.click(screen.getByRole("button", { name: "next →" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "publishJob" }));
    });
    await screen.findByRole("alert");
    await waitFor(() => {
      expect(input("title")).toHaveValue("Driver");
      expect(input("description")).toHaveValue("Important details");
      expect(input("salaryMin")).toHaveValue("5 000 000");
      expect(input("nightShift")).toBeChecked();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "publishJob" }));
    });
    await waitFor(() => expect(actions.createJob).toHaveBeenCalledTimes(2));
    expect(actions.track).not.toHaveBeenCalledWith("vacancy_post_complete");
    await waitFor(() =>
      expect(input("description")).toHaveValue("Important details"),
    );
  });
});
