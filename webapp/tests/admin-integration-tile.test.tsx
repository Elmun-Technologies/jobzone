import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { IntegrationTile } from "@/components/admin/integration-tile";

const replace = vi.hoisted(() => vi.fn());
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/admin/integrations",
  useRouter: () => ({ replace }),
}));

const tile = (props: { connected?: boolean; startOpen?: boolean }) => (
  <IntegrationTile
    title="Resend"
    short="Email xatlar"
    connected={props.connected ?? false}
    startOpen={props.startOpen}
    icon={null}
  >
    <p>sozlama</p>
  </IntegrationTile>
);

beforeEach(() => replace.mockClear());

it("shows the state on the card and the settings only once it is pressed", () => {
  render(tile({}));
  expect(screen.getByText("Ulanmagan")).toBeInTheDocument();
  expect(screen.queryByText("sozlama")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Resend/ }));
  expect(screen.getByRole("dialog", { name: "Resend" })).toHaveTextContent(
    "sozlama",
  );
  fireEvent.click(screen.getByRole("button", { name: "Yopish" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(replace).not.toHaveBeenCalled();
});

it("comes back open after an action, and forgets it once closed", () => {
  render(tile({ connected: true, startOpen: true }));
  expect(screen.getByRole("dialog")).toHaveTextContent("Ulangan");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(replace).toHaveBeenCalledWith("/admin/integrations", {
    scroll: false,
  });
});
