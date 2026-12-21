import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  apply: vi.fn(),
  push: vi.fn(),
  track: vi.fn(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("@/lib/actions/apply", () => ({ applyToJob: mocks.apply }));
vi.mock("@/lib/analytics/track", () => ({ track: mocks.track }));
import { ApplyForm } from "@/components/jobs/apply-form";
const questions = [
  { id: "q1", label: "Do you drive?", type: "yesno", required: true },
  { id: "q2", label: "Experience?", type: "text", required: false },
];
function fill(container: HTMLElement) {
  fireEvent.change(container.querySelector('[name="coverLetter"]')!, {
    target: { value: "My letter" },
  });
  fireEvent.change(container.querySelector('[name="answer:q1"]')!, {
    target: { value: "yes" },
  });
  fireEvent.change(container.querySelector('[name="answer:q2"]')!, {
    target: { value: "Five years" },
  });
}
beforeEach(() => {
  sessionStorage.clear();
  mocks.apply.mockReset();
  mocks.push.mockReset();
  mocks.track.mockReset();
});
afterEach(() => cleanup());
describe("application draft", () => {
  it("stashes the submitted answers before redirecting a signed-out user", async () => {
    mocks.apply.mockResolvedValue({ signedOut: true });
    const { container } = render(
      <ApplyForm jobId="job" questions={questions} requireCoverLetter />,
    );
    expect(container.querySelector('[name="coverLetter"]')).toBeRequired();
    fill(container);
    fireEvent.click(screen.getByRole("button", { name: "submit" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalled());
    expect(mocks.track).not.toHaveBeenCalled();
    expect(
      JSON.parse(sessionStorage.getItem("yolla-apply-draft:job")!),
    ).toEqual({
      coverLetter: "My letter",
      answers: { q1: "yes", q2: "Five years" },
    });
  });
  it("restores letter and answers after repeated server errors", async () => {
    mocks.apply.mockResolvedValue({ error: "unknown" });
    const { container } = render(
      <ApplyForm jobId="job" questions={questions} />,
    );
    fill(container);
    fireEvent.click(screen.getByRole("button", { name: "submit" }));
    await screen.findByRole("alert");
    await waitFor(() =>
      expect(container.querySelector('[name="coverLetter"]')).toHaveValue(
        "My letter",
      ),
    );
    expect(container.querySelector('[name="answer:q1"]')).toHaveValue("yes");
    expect(container.querySelector('[name="answer:q2"]')).toHaveValue(
      "Five years",
    );
    fireEvent.click(screen.getByRole("button", { name: "submit" }));
    await waitFor(() => expect(mocks.apply).toHaveBeenCalledTimes(2));
    expect(mocks.track).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(container.querySelector('[name="answer:q2"]')).toHaveValue(
        "Five years",
      ),
    );
  });
});
