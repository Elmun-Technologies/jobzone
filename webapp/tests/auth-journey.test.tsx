import {
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { vi, expect, it, beforeEach, afterEach } from "vitest";
import en from "../messages/en.json";
import { AuthMethods } from "@/components/auth/auth-methods";
import { AdminFactor } from "@/components/auth/admin-factor";
import { RecoveryAccess } from "@/components/auth/recovery-access";
const m = vi.hoisted(() => ({
  send: vi.fn(),
  verify: vi.fn(),
  rpc: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  second: vi.fn(),
  getUser: vi.fn(),
  update: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, replace: m.replace, refresh: vi.fn() }),
}));
vi.mock("@/lib/auth/actions", () => ({
  signInAction: vi.fn(),
  signUpAction: vi.fn(),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      signInWithOtp: m.send,
      verifyOtp: m.verify,
      mfa: { challengeAndVerify: m.second },
      getUser: m.getUser,
      updateUser: m.update,
    },
    rpc: m.rpc,
  }),
}));
const view = (child: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {child}
    </NextIntlClientProvider>,
  );
beforeEach(() => {
  sessionStorage.clear();
  vi.resetAllMocks();
  m.send.mockResolvedValue({ error: null });
  m.verify.mockResolvedValue({ error: null });
  m.rpc.mockResolvedValue({ data: true, error: null });
});
afterEach(cleanup);
function submit(value: string) {
  const input = screen.getAllByRole("textbox")[0];
  fireEvent.change(input, { target: { value } });
  fireEvent.submit(input.closest("form")!);
}
it("keeps the employer's draft and guards repeat OTP requests", async () => {
  view(
    <AuthMethods
      mode="signIn"
      initialRole="employer"
      next="/en/post?draft=5"
    />,
  );
  submit("90 123 45 67");
  const resend = await screen.findByRole("button", { name: /Resend code/ });
  expect(resend.hasAttribute("disabled")).toBe(true);
  fireEvent.click(resend);
  expect(m.send).toHaveBeenCalledOnce();
  submit("123456");
  await waitFor(() =>
    expect(m.push).toHaveBeenCalledWith(
      "/en/employer/onboarding?next=%2Fen%2Fpost%3Fdraft%3D5",
    ),
  );
});
it("hides provider errors", async () => {
  m.send.mockResolvedValue({
    error: { message: "private provider details", status: 503 },
  });
  view(<AuthMethods mode="signIn" />);
  submit("90 123 45 67");
  expect(await screen.findByText(en.auth.errUnknown)).toBeTruthy();
  expect(screen.queryByText(/private provider/)).toBeNull();
});
it("recovery does not create another account", async () => {
  view(<RecoveryAccess kind="recover" />);
  fireEvent.click(screen.getByText(en.auth.recoverAccount));
  submit("demo@example.test");
  await screen.findByText(en.auth.emailNotice);
  expect(m.send).toHaveBeenCalledWith({
    email: "demo@example.test",
    options: {
      shouldCreateUser: false,
      emailRedirectTo: expect.stringContaining("account%2Fsettings"),
    },
  });
});
it("never changes the phone after an account switch", async () => {
  m.getUser.mockResolvedValue({
    data: { user: { id: "other", email_confirmed_at: "now" } },
  });
  view(<RecoveryAccess kind="link" account="me" hasEmail emailVerified />);
  fireEvent.click(screen.getByText(en.auth.changeLogin));
  submit("+998901234567");
  await screen.findByText(en.auth.errUnknown);
  expect(m.update).not.toHaveBeenCalled();
});
it("does not open admin until the new session is accepted by the database", async () => {
  m.second.mockResolvedValue({ error: null });
  m.rpc.mockResolvedValueOnce({ data: false, error: null });
  view(<AdminFactor id="test" />);
  submit("123456");
  await screen.findByText(en.auth.mfaError);
  expect(m.replace).not.toHaveBeenCalled();
  submit("123456");
  await waitFor(() => expect(m.replace).toHaveBeenCalledWith("/en/admin"));
});
