import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";

import { WorkHistory } from "@/components/resume/resume-history";
import type { ExperienceEntry } from "@/lib/data/resume-draft";
import { resume } from "../messages/en.json";

afterEach(cleanup);

const existing: ExperienceEntry = {
  id: "previous",
  title: "Sales manager",
  companyName: "ABC",
  description: "",
  startYear: 2021,
  startMonth: 1,
  endYear: 2024,
  endMonth: 6,
  current: false,
};

function Editor() {
  const [entries, setEntries] = useState([existing]);
  return (
    <NextIntlClientProvider locale="en" messages={{ resume }}>
      <WorkHistory entries={entries} onChange={setEntries} />
      <output>{JSON.stringify(entries)}</output>
    </NextIntlClientProvider>
  );
}

it("edits one job without dropping saved IDs, dates or the other rows", () => {
  render(<Editor />);
  fireEvent.click(screen.getByRole("button", { name: resume.addJob }));
  fireEvent.change(screen.getAllByLabelText(resume.company)[1], {
    target: { value: "XYZ" },
  });
  fireEvent.click(screen.getAllByLabelText(resume.currentlyWorking)[1]);
  expect(screen.getAllByLabelText(resume.endYear)).toHaveLength(1);
  const saved = () => JSON.parse(screen.getByRole("status").textContent!);
  expect(saved()).toEqual([
    existing,
    expect.objectContaining({ companyName: "XYZ", current: true }),
  ]);
  fireEvent.click(screen.getAllByRole("button", { name: resume.remove })[1]);
  expect(saved()).toEqual([existing]);
});
