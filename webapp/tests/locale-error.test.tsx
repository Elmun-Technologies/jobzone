import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
import LocaleError from "@/app/[locale]/error";
afterEach(() => cleanup());
describe("locale error screen", () => {
  it("re-fetches failed server data on retry", () => {
    const retry = vi.fn();
    render(<LocaleError error={new Error("offline")} unstable_retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("error");
    fireEvent.click(screen.getByRole("button", { name: "retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
