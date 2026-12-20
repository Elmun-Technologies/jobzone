import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import uz from "../messages/uz.json";

vi.mock("@/lib/auth/actions", () => ({
  signInAction: vi.fn(),
  signUpAction: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: {} }),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { AuthMethods } from "@/components/auth/auth-methods";

const t = uz.auth;

function renderWith(providers: {
  email: boolean;
  google: boolean;
  phone: boolean;
}) {
  return render(
    <NextIntlClientProvider locale="uz" messages={uz}>
      <AuthMethods mode="signIn" providers={providers} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("AuthMethods with the backend's switches", () => {
  it("offers every method when all are on", () => {
    renderWith({ email: true, google: true, phone: true });
    expect(screen.getByText(t.continueWithGoogle)).toBeTruthy();
    expect(screen.getByText(t.continueWithEmail)).toBeTruthy();
  });

  it("hides Google when the auth server has it off", () => {
    renderWith({ email: true, google: false, phone: true });
    expect(screen.queryByText(t.continueWithGoogle)).toBeNull();
    expect(screen.getByText(t.continueWithEmail)).toBeTruthy();
  });

  it("opens the email form straight away when email is the only way in", () => {
    renderWith({ email: true, google: false, phone: false });
    expect(screen.queryByText(t.continueWithGoogle)).toBeNull();
    expect(screen.queryByText(t.continueWithEmail)).toBeNull();
    expect(screen.queryByText(t.otherMethods)).toBeNull();
    expect(document.querySelector('input[type="password"]')).toBeTruthy();
  });
});
