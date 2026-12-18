import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";

import uzMessages from "../messages/uz.json";

const {
  mockPush,
  mockRefresh,
  mockSignInWithOtp,
  mockVerifyOtp,
  mockRpc,
  mockTrack,
} = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockRefresh: vi.fn(),
  mockSignInWithOtp: vi.fn(),
  mockVerifyOtp: vi.fn(),
  mockRpc: vi.fn(),
  mockTrack: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      signInWithOtp: mockSignInWithOtp,
      verifyOtp: mockVerifyOtp,
    },
    rpc: mockRpc,
  }),
}));

vi.mock("@/lib/analytics/track", () => ({
  track: mockTrack,
}));

import {
  normalizeOtpPhone,
  PhoneOtpForm,
} from "@/components/auth/phone-otp-form";
import { PhoneLink, sanitizeTelHref } from "@/components/jobs/phone-link";
import { salaryPinMarkup } from "@/components/map/pin-markup";

describe("0098: normalizeOtpPhone & PhoneOtpForm Telegram OTP flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSignInWithOtp.mockResolvedValue({ error: null });
    mockVerifyOtp.mockResolvedValue({ error: null });
    mockRpc.mockResolvedValue({ data: null, error: null });
  });

  it("normalizes local Uzbek and international phone formats and rejects invalid strings", () => {
    expect(normalizeOtpPhone("90 123 45 67")).toBe("+998901234567");
    expect(normalizeOtpPhone("8 (90) 123-45-67")).toBe("+998901234567");
    expect(normalizeOtpPhone("998 90 123 45 67")).toBe("+998901234567");
    expect(normalizeOtpPhone("+998 90 123 45 67")).toBe("+998901234567");
    expect(normalizeOtpPhone("+7 (999) 123-45-67")).toBe("+79991234567");
    expect(normalizeOtpPhone("12345")).toBeNull();
    expect(normalizeOtpPhone("")).toBeNull();
  });

  it("accepts local Uzbek phone without +998, strips spaces in OTP code, calls confirm_phone, and redirects safely", async () => {
    render(
      <NextIntlClientProvider locale="uz" messages={uzMessages}>
        <PhoneOtpForm next="/uz/employer/jobs?tab=open" />
      </NextIntlClientProvider>,
    );

    const phoneInput = screen.getByPlaceholderText("+998 90 123 45 67");
    fireEvent.change(phoneInput, { target: { value: "90 123 45 67" } });
    fireEvent.submit(phoneInput.closest("form")!);

    await waitFor(() => {
      expect(mockSignInWithOtp).toHaveBeenCalledWith({
        phone: "+998901234567",
      });
    });

    const codeInput = await screen.findByRole("textbox");
    fireEvent.change(codeInput, { target: { value: "123 456" } });
    fireEvent.submit(codeInput.closest("form")!);

    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalledWith({
        phone: "+998901234567",
        token: "123456",
        type: "sms",
      });
      expect(mockRpc).toHaveBeenCalledWith("confirm_phone");
      expect(mockPush).toHaveBeenCalledWith("/uz/employer/jobs?tab=open");
      expect(mockRefresh).toHaveBeenCalled();
    });
  });
});

describe("0098: PhoneLink tel sanitization & map pin attribute escaping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sanitizes tel: links to optional leading + and digits only", () => {
    expect(sanitizeTelHref("+998 (90) 123-45-67")).toBe("tel:+998901234567");
    expect(sanitizeTelHref("90 123 45 67")).toBe("tel:901234567");
    expect(sanitizeTelHref("javascript:alert(1)")).toBeNull();
    expect(sanitizeTelHref("---")).toBeNull();
  });

  it("renders a safe tel: anchor for valid numbers and non-clickable text when no digits exist", () => {
    const { rerender } = render(
      <PhoneLink
        phone="+998 (90) 123-45-67"
        jobId="job-1"
        companyId="comp-1"
      />,
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("tel:+998901234567");
    fireEvent.click(link);
    expect(mockTrack).toHaveBeenCalledWith("phone_click", {
      job_id: "job-1",
      company_id: "comp-1",
    });

    rerender(<PhoneLink phone="---" jobId="job-1" companyId="comp-1" />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("---")).toBeTruthy();
  });

  it("escapes data-job-id in salaryPinMarkup while preserving Yandex $[properties.jobId] tokens", () => {
    const malicious = salaryPinMarkup({
      pill: "5 mln",
      jobId: `id" onclick="alert(1)`,
      cls: "",
    });
    expect(malicious).toContain(
      `data-job-id="id&quot; onclick=&quot;alert(1)"`,
    );
    expect(malicious).not.toContain(`" onclick="`);

    const yandex = salaryPinMarkup({
      pill: "$[properties.pill]",
      jobId: "$[properties.jobId]",
      cls: "$[properties.pinClass]",
    });
    expect(yandex).toContain(`data-job-id="$[properties.jobId]"`);
  });
});

describe("Yolla (2-L) brand consistency across email & i18n surfaces", () => {
  it("contains zero 3-L 'Yollla' brand spellings in outbound emails, web messages, and Flutter ARB catalogs", () => {
    const repoRoot = join(process.cwd(), "..");
    const filesToCheck = [
      join(repoRoot, "supabase/functions/_shared/email.ts"),
      join(repoRoot, "supabase/functions/_shared/email-templates.ts"),
      join(repoRoot, "webapp/messages/uz.json"),
      join(repoRoot, "webapp/messages/ru.json"),
      join(repoRoot, "webapp/messages/en.json"),
      join(repoRoot, "lib/localization/l10n/app_uz.arb"),
      join(repoRoot, "lib/localization/l10n/app_ru.arb"),
      join(repoRoot, "lib/localization/l10n/app_en.arb"),
    ];

    for (const file of filesToCheck) {
      const content = readFileSync(file, "utf8");
      // Strip single-line comments before checking user-visible strings.
      const nonComment = content
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("//"))
        .join("\n");
      // The brand is "Yolla" (two L). The domain yollla.uz keeps its spelling,
      // so only the capitalised display name is checked.
      expect(
        /\bYollla(?!\.uz)/.test(nonComment),
        `Found 3-L 'Yollla' brand spelling in ${file}`,
      ).toBe(false);
    }
  });
});
