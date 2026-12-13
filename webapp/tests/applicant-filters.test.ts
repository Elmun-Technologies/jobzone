import { describe, expect, it } from "vitest";

import {
  applicantViewQuery,
  applyApplicantView,
  readApplicantView,
  toggleFilter,
  type ApplicantFacet,
} from "@/lib/applicant-filters";
import { limitFromError } from "@/lib/plan-limit";

const facet = (
  id: string,
  over: Partial<ApplicantFacet> = {},
): ApplicantFacet => ({
  applicationId: id,
  workerVerified: false,
  experienceCount: 0,
  experienceLevel: null,
  certificateCount: 0,
  screeningScore: null,
  ...over,
});

const list = ["a", "b", "c", "d"].map((applicationId) => ({ applicationId }));

describe("applicant filters (0117)", () => {
  it("reads only known filters and the screening sort", () => {
    expect(
      readApplicantView({ f: "exp,bogus,verified", sort: "screening" }),
    ).toEqual({ filters: ["verified", "exp"], screeningSort: true });
    expect(readApplicantView({})).toEqual({
      filters: [],
      screeningSort: false,
    });
  });

  it("toggles a filter and writes a stable query", () => {
    const v = toggleFilter(
      { filters: ["cert"], screeningSort: false },
      "verified",
    );
    expect(v.filters).toEqual(["verified", "cert"]);
    expect(applicantViewQuery(v)).toBe("?f=verified%2Ccert");
    expect(applicantViewQuery(toggleFilter(v, "verified"))).toBe("?f=cert");
    expect(applicantViewQuery({ filters: [], screeningSort: false })).toBe("");
  });

  it("returns the list unchanged without facets (no plan)", () => {
    expect(
      applyApplicantView(list, null, { filters: ["exp"], screeningSort: true }),
    ).toBe(list);
  });

  it("filters on every chosen facet", () => {
    const facets = new Map([
      ["a", facet("a", { workerVerified: true, experienceCount: 2 })],
      ["b", facet("b", { experienceLevel: "1_3" })],
      ["c", facet("c", { experienceLevel: "none", certificateCount: 1 })],
      ["d", facet("d", { workerVerified: true })],
    ]);
    const ids = (filters: ("verified" | "exp" | "cert")[]) =>
      applyApplicantView(list, facets, { filters, screeningSort: false }).map(
        (x) => x.applicationId,
      );
    expect(ids(["exp"])).toEqual(["a", "b"]);
    expect(ids(["verified", "exp"])).toEqual(["a"]);
    expect(ids(["cert"])).toEqual(["c"]);
    expect(ids([])).toEqual(["a", "b", "c", "d"]);
  });

  it("sorts by screening score, keeping the database order on ties", () => {
    const facets = new Map([
      ["a", facet("a", { screeningScore: 1 })],
      ["b", facet("b", { screeningScore: 3 })],
      ["c", facet("c", { screeningScore: 1 })],
      ["d", facet("d", { screeningScore: 3 })],
    ]);
    expect(
      applyApplicantView(list, facets, {
        filters: [],
        screeningSort: true,
      }).map((x) => x.applicationId),
    ).toEqual(["b", "d", "a", "c"]);
  });
});

describe("limitFromError", () => {
  it("reads the limit from the hint of the matching code only", () => {
    expect(
      limitFromError(
        { message: "candidate_invite_limit", hint: "3" },
        "candidate_invite_limit",
      ),
    ).toBe(3);
    expect(
      limitFromError(
        { message: "candidate_contact_limit", hint: null },
        "candidate_contact_limit",
      ),
    ).toBe(0);
    expect(
      limitFromError({ message: "not authorized" }, "candidate_invite_limit"),
    ).toBeUndefined();
    expect(limitFromError(null, "candidate_invite_limit")).toBeUndefined();
  });
});
