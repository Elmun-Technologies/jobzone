import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
import EmployerError from "@/app/[locale]/employer/error";

afterEach(() => cleanup());
describe("employer error screen", () => {
  it("shows an error and retries the server data", () => {
    const retry = vi.fn();
    render(
      <EmployerError error={new Error("failure")} unstable_retry={retry} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("error");
    fireEvent.click(screen.getByRole("button", { name: "retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
