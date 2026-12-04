import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
import ApplicantError from "@/app/[locale]/employer/jobs/[id]/applicants/[appId]/error";

afterEach(() => cleanup());

describe("applicant error screen", () => {
  it("shows a localized error and re-fetches on retry", () => {
    const retry = vi.fn();
    render(
      <ApplicantError error={new Error("failure")} unstable_retry={retry} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("resumeLoadError");
    fireEvent.click(screen.getByRole("button", { name: "retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
