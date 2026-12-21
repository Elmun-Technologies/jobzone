import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { VacancyInviteTool } from "@/components/admin/vacancy-invite-tool";
import {
  draftFromFormData,
  draftFromInvite,
} from "@/components/employer/job-draft";
import { EmploymentFields } from "@/components/employer/job-form-fields";
import { adminStrings } from "@/lib/admin/strings";
import {
  decodeJobInvite,
  INVITE_PARAM,
  INVITE_PERIODS,
} from "@/lib/job-invite";
import uz from "../messages/uz.json";

const s = adminStrings.invite;
const labels = uz.employer.post;
const category = { id: "3f2b8c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f", name: "Savdo" };

function renderTool() {
  return render(
    <NextIntlClientProvider locale="uz" messages={uz}>
      <VacancyInviteTool
        origin="https://yolla.example"
        categories={[category]}
      />
    </NextIntlClientProvider>,
  );
}

function readDraft(url: string) {
  const invite = decodeJobInvite(new URL(url).searchParams.get(INVITE_PARAM));
  expect(invite).not.toBeNull();
  return draftFromInvite(invite!);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("admin vacancy invite periods", () => {
  it("carries an explicit daily rate into the employer form and invalidates stale links", () => {
    const view = renderTool();
    const period = screen.getByLabelText(
      labels.salaryPeriod,
    ) as HTMLSelectElement;
    expect(period.value).toBe("month");
    expect(Array.from(period.options, (o) => o.text)).toEqual(
      INVITE_PERIODS.map((p) => labels.period[p]),
    );
    for (const [label, value] of [
      [s.title, "Kassir"],
      [s.category, category.id],
      [s.city, "Toshkent"],
      [s.salaryFrom, "150 ming"],
    ]) {
      fireEvent.change(screen.getByLabelText(label + " *"), {
        target: { value },
      });
    }
    fireEvent.change(period, { target: { value: "day" } });
    fireEvent.click(screen.getByRole("button", { name: s.make }));
    const draft = readDraft(
      screen.getByRole("link", { name: s.open }).getAttribute("href")!,
    );
    expect(draft).toMatchObject({ salaryPeriod: "day", salaryMin: "150000" });
    fireEvent.change(period, { target: { value: "week" } });
    expect(screen.queryByRole("link", { name: s.open })).toBeNull();
    view.unmount();
    const employer = render(
      <NextIntlClientProvider locale="uz" messages={uz}>
        <form>
          <EmploymentFields draft={draft} />
        </form>
      </NextIntlClientProvider>,
    );
    const form = employer.container.querySelector("form")!;
    expect(draftFromFormData(new FormData(form)).salaryPeriod).toBe("day");
  });

  it("keeps row overrides in individual and bulk links without leaking them to a new paste", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderTool();
    const sheet = screen.getByLabelText(s.bulkTitle);
    const text =
      "Kassir;Savdo;Toshkent;150000\nSotuvchi;Savdo;Samarqand;220 тыс.";
    fireEvent.change(screen.getByLabelText(s.bulkPeriod), {
      target: { value: "day" },
    });
    fireEvent.change(sheet, { target: { value: text } });
    const second = screen.getByLabelText(
      labels.salaryPeriod + " #2",
    ) as HTMLSelectElement;
    fireEvent.change(second, { target: { value: "week" } });
    fireEvent.click(
      within(screen.getAllByRole("listitem")[1]).getByRole("button", {
        name: s.copyLink,
      }),
    );
    expect(readDraft(writeText.mock.calls[0][0])).toMatchObject({
      salaryPeriod: "week",
      salaryMin: "220000",
    });
    fireEvent.click(screen.getByRole("button", { name: s.copyAll }));
    const copied = String(writeText.mock.calls[1][0]).split("\n");
    expect(
      copied.map((row) => readDraft(row.split("\t")[2]).salaryPeriod),
    ).toEqual(["day", "week"]);
    fireEvent.change(sheet, {
      target: { value: text.replace("Sotuvchi", "Kuryer") },
    });
    expect(second.value).toBe("day");
    expect(
      (screen.getByLabelText(labels.salaryPeriod) as HTMLSelectElement).value,
    ).toBe("month");
  });
});
