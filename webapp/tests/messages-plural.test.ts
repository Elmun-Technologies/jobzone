import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "../messages/en.json";
import ru from "../messages/ru.json";
import uz from "../messages/uz.json";

// A count next to a noun must agree with it: "1 кандидатов" / "3 вакансий" /
// "1 applicants" read as broken. ru and en select the form with ICU plural;
// the grouped label ("1 234") rides in `count`, the number in `num`.
describe("count messages agree with their number", () => {
  it("ru picks one / few / many", () => {
    const t = createTranslator({ locale: "ru", messages: ru });
    expect(t("employer.applicantsCount", { count: 1 })).toBe("1 кандидат");
    expect(t("employer.applicantsCount", { count: 3 })).toBe("3 кандидата");
    expect(t("employer.applicantsCount", { count: 5 })).toBe("5 кандидатов");
    expect(t("employer.applicantsCount", { count: 0 })).toBe("0 кандидатов");
    expect(t("company.openJobsCount", { count: 21 })).toBe(
      "21 открытая вакансия",
    );
    expect(t("explore.map.results", { count: 8 })).toBe("8 вакансий");
    expect(t("home.vacancyCount", { count: "1 234", num: 1234 })).toBe(
      "1 234 вакансии",
    );
    expect(t("landingPage.resultsCount", { count: "1", num: 1 })).toBe(
      "Найдена 1 вакансия",
    );
  });

  it("en picks one / other", () => {
    const t = createTranslator({ locale: "en", messages: en });
    expect(t("employer.applicantsCount", { count: 1 })).toBe("1 applicant");
    expect(t("employer.applicantsCount", { count: 2 })).toBe("2 applicants");
    expect(t("jobs.resultsCount", { count: "1", num: 1 })).toBe("1 job found");
    expect(t("home.jobCount", { count: "2 500", num: 2500 })).toBe(
      "2 500 jobs",
    );
  });

  it("uz keeps the grouped label and ignores the extra number", () => {
    const t = createTranslator({ locale: "uz", messages: uz });
    expect(t("home.vacancyCount", { count: "1 234", num: 1234 })).toContain(
      "1 234",
    );
  });
});
