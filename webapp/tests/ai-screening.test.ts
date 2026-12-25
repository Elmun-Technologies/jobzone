import { describe, expect, it } from "vitest";

import {
  clock,
  formatPacks,
  interviewsLeft,
  knownFlags,
  localName,
  parsePacks,
  readConfig,
  readDetail,
  readMyScreening,
  readMyScreenings,
  readQuota,
  readResults,
  readTracks,
  resultCounts,
  screeningLangFor,
  screeningNeedsCandidate,
  secondsLeft,
  reasoningResult,
  skillScores,
  suggestedTrack,
  testAnswers,
} from "@/lib/ai-screening";

describe("AI screening: the candidate", () => {
  it("reads the session without anything that scores the candidate", () => {
    const s = readMyScreening({
      status: "testing",
      lang: "ru",
      job_id: "j1",
      job_title: "Kassir",
      company_name: "Market",
      expires_at: "2026-12-20T10:00:00Z",
      test_minutes: 12,
      test_size: 2,
      test: {
        deadline: "2026-12-17T10:12:00Z",
        items: [
          { prompt: "2+2?", options: ["3", "4"] },
          { prompt: "Qaytim?", options: ["1", "2", "3"] },
        ],
      },
      transcript: [],
      overall: 91,
      test_score: 100,
    });
    expect(s?.status).toBe("testing");
    expect(s?.lang).toBe("ru");
    expect(s?.jobTitle).toBe("Kassir");
    expect(s?.test?.questions).toHaveLength(2);
    expect(s?.test?.questions[1].options).toEqual(["1", "2", "3"]);
    // Even if a score were sent, the candidate's shape has no place for it.
    expect(Object.keys(s ?? {})).not.toContain("overall");
    expect(Object.keys(s ?? {})).not.toContain("testScore");
  });

  it("has no test outside the testing step and keeps the conversation", () => {
    const s = readMyScreening({
      status: "interview",
      test: null,
      transcript: [
        { role: "agent", text: "Salom", at: "x" },
        { role: "candidate", text: "Salom!" },
        { role: "agent", text: "" },
        { role: "system", text: "odd role reads as the agent" },
      ],
    });
    expect(s?.test).toBeNull();
    expect(s?.transcript).toEqual([
      { role: "agent", text: "Salom" },
      { role: "candidate", text: "Salom!" },
      { role: "agent", text: "odd role reads as the agent" },
    ]);
    expect(readMyScreening(null)).toBeNull();
    expect(readMyScreening({})).toBeNull();
    // A status this build does not know is treated as closed, not as open.
    expect(readMyScreening({ status: "paused" })?.status).toBe("expired");
  });

  it("asks the candidate to go on only while a step is theirs", () => {
    const map = readMyScreenings([
      { application_id: "a1", status: "invited" },
      { application_id: "a2", status: "scoring" },
      { application_id: "a3", status: "completed" },
      { application_id: "", status: "invited" },
    ]);
    expect(map.size).toBe(3);
    expect(screeningNeedsCandidate(map.get("a1"))).toBe(true);
    expect(screeningNeedsCandidate("testing")).toBe(true);
    expect(screeningNeedsCandidate("interview")).toBe(true);
    expect(screeningNeedsCandidate(map.get("a2"))).toBe(false);
    expect(screeningNeedsCandidate(map.get("a3"))).toBe(false);
    expect(screeningNeedsCandidate("declined")).toBe(false);
    expect(screeningNeedsCandidate(map.get("none"))).toBe(false);
  });

  it("counts the test's time down and never below zero", () => {
    const now = Date.parse("2026-12-17T10:00:00Z");
    expect(secondsLeft("2026-12-17T10:12:34Z", now)).toBe(754);
    expect(secondsLeft("2026-12-17T09:00:00Z", now)).toBe(0);
    expect(secondsLeft(null, now)).toBe(0);
    expect(secondsLeft("not a date", now)).toBe(0);
    expect(clock(754)).toBe("12:34");
    expect(clock(9)).toBe("0:09");
    expect(clock(-5)).toBe("0:00");
  });

  it("sends one answer per question, an open one as -1", () => {
    expect(testAnswers(4, { 0: 2, 2: 0 })).toEqual([2, -1, 0, -1]);
    expect(testAnswers(0, {})).toEqual([]);
    expect(testAnswers(2, { 0: -3, 1: 1.5 })).toEqual([-1, -1]);
  });

  it("interviews in Uzbek or Russian only", () => {
    expect(screeningLangFor("ru")).toBe("ru");
    expect(screeningLangFor("uz")).toBe("uz");
    expect(screeningLangFor("en")).toBe("uz");
  });
});

describe("AI screening: the employer", () => {
  const tracks = readTracks([
    {
      code: "retail_sales",
      category_slugs: ["retail"],
      name: { uz: "Sotuvchi / kassir", ru: "Продавец / кассир" },
      competencies: [
        { key: "selling", name: { uz: "Sotish", ru: "Продажи" }, weight: 2 },
      ],
      test_size: 8,
      test_minutes: 12,
    },
    { code: "call_center", category_slugs: ["call-center"], name: {} },
    { code: "" },
  ]);

  it("reads the tracks and names them in the reader's language", () => {
    expect(tracks.map((t) => t.code)).toEqual(["retail_sales", "call_center"]);
    expect(localName(tracks[0].name, "ru")).toBe("Продавец / кассир");
    // No English name stored: Uzbek, the product's first language.
    expect(localName(tracks[0].name, "en")).toBe("Sotuvchi / kassir");
    expect(localName(tracks[1].name, "uz", "call_center")).toBe("call_center");
    expect(tracks[0].competencies[0]).toEqual({
      key: "selling",
      name: { uz: "Sotish", ru: "Продажи" },
      weight: 2,
      kind: null,
    });
  });

  it("suggests the track of the vacancy's category", () => {
    expect(suggestedTrack(tracks, "call-center")).toBe("call_center");
    expect(suggestedTrack(tracks, "drivers")).toBe("retail_sales");
    expect(suggestedTrack(tracks, null)).toBe("retail_sales");
    expect(suggestedTrack([], "retail")).toBe("");
    const general = readTracks([{ code: "call_center" }, { code: "general" }]);
    expect(suggestedTrack(general, "drivers")).toBe("general");
  });

  it("adds the month's rest and the packs into what is left", () => {
    const q = readQuota({
      enabled: true,
      monthly_limit: 20,
      used: 17,
      pack_balance: 10,
      packs: { "50": 200000, "10": 50000, bad: 1, "5": 0 },
    });
    expect(q.packs).toEqual([
      { size: 10, priceUzs: 50000 },
      { size: 50, priceUzs: 200000 },
    ]);
    expect(interviewsLeft(q)).toBe(13);
    // The month is used up: only the pack counts, never a negative rest.
    expect(
      interviewsLeft(readQuota({ monthly_limit: 20, used: 25, pack_balance: 4 })),
    ).toBe(4);
    // A plan without the feature and no pack: nothing.
    expect(interviewsLeft(readQuota({ monthly_limit: 0, used: 0 }))).toBe(0);
    // No limit (null or -1).
    expect(interviewsLeft(readQuota({ monthly_limit: null }))).toBeNull();
    expect(interviewsLeft(readQuota({ monthly_limit: -1 }))).toBeNull();
    expect(readQuota(null).enabled).toBe(false);
  });

  it("reads a vacancy's setting", () => {
    expect(readConfig([])).toBeNull();
    expect(
      readConfig([{ track_code: "call_center", enabled: true, shortlist_size: 3 }]),
    ).toEqual({ trackCode: "call_center", enabled: true, shortlistSize: 3 });
  });

  it("keeps the database's ranking and counts who is where", () => {
    const rows = readResults([
      {
        application_id: "a1",
        applicant_id: "u1",
        full_name: " Dilnoza ",
        status: "completed",
        test_score: 88,
        interview_score: 90,
        overall: 89,
        recommendation: "strong",
        summary: "ok",
        flags: ["evasive"],
        rank: 1,
        shortlisted: true,
      },
      { application_id: "a2", status: "interview", rank: null },
      { application_id: "a3", status: "declined" },
      { application_id: "a4", status: "expired" },
      { application_id: "a5", status: "completed", recommendation: "great" },
    ]);
    expect(rows.map((r) => r.applicationId)).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
      "a5",
    ]);
    expect(rows[0].fullName).toBe("Dilnoza");
    expect(rows[0].shortlisted).toBe(true);
    expect(rows[1].overall).toBeNull();
    // An unknown recommendation is no recommendation.
    expect(rows[4].recommendation).toBeNull();
    expect(resultCounts(rows)).toEqual({
      completed: 2,
      inProgress: 1,
      notTaken: 2,
    });
  });

  it("reads one candidate's evidence", () => {
    const d = readDetail({
      status: "completed",
      lang: "uz",
      test: [
        {
          prompt: "Qaytim?",
          options: ["13 000", "12 000"],
          competency: "cash_accuracy",
          correct: 0,
          answer: 1,
        },
        { prompt: "x", options: ["a"], correct: 0, answer: null },
      ],
      test_score: 50,
      transcript: [{ role: "candidate", text: "Ha" }],
      scores: {
        selling: { score: 4, evidence: "Misol keltirdi" },
        broken: { evidence: "no score" },
      },
      interview_score: 75,
      overall: 68,
      recommendation: "consider",
      summary: "Yaxshi",
      flags: ["no_interview_quota", "made_up"],
    });
    expect(d?.test[0].answer).toBe(1);
    expect(d?.test[1].answer).toBeNull();
    expect(d?.scores).toEqual([
      { key: "selling", score: 4, evidence: "Misol keltirdi" },
    ]);
    expect(d?.recommendation).toBe("consider");
    // Only flags the pages have words for are shown.
    expect(knownFlags(d?.flags ?? [])).toEqual(["no_interview_quota"]);
    expect(readDetail(null)).toBeNull();
  });
});

describe("AI screening: the admin's packs", () => {
  it("parses size=price pairs and refuses anything else", () => {
    expect(parsePacks("10=50000, 50 = 200 000")).toEqual({
      "10": 50000,
      "50": 200000,
    });
    expect(parsePacks("10:50000\n50:200000")).toEqual({
      "10": 50000,
      "50": 200000,
    });
    expect(parsePacks("")).toEqual({});
    expect(parsePacks("ten=50000")).toBeNull();
    expect(parsePacks("10=0")).toBeNull();
    expect(parsePacks("0=100")).toBeNull();
    expect(parsePacks("10")).toBeNull();
  });

  it("shows the packs the way they are typed", () => {
    const text = formatPacks([
      { size: 10, priceUzs: 50000 },
      { size: 50, priceUzs: 200000 },
    ]);
    expect(text).toBe("10=50000, 50=200000");
    expect(parsePacks(text)).toEqual({ "10": 50000, "50": 200000 });
  });
});

describe("AI screening: the verdict's parts (0155)", () => {
  const comp = (key: string, kind: "hard" | "soft" | null, weight = 1) => ({
    key,
    kind,
    weight,
    name: {},
  });

  it("averages hard and soft skills apart, by weight", () => {
    const comps = [comp("a", "hard", 3), comp("b", "hard"), comp("c", "soft"), comp("d", null)];
    const score = (key: string, n: number) => ({ key, score: n, evidence: "" });
    expect(
      skillScores([score("a", 5), score("b", 1), score("c", 3), score("d", 1)], comps),
    ).toEqual({ hard: 75, soft: 50 });
    // Older sessions have no kinds, and an unfinished one no scores.
    expect(skillScores([score("d", 5)], comps)).toEqual({ hard: null, soft: null });
  });

  it("reads the fit and the reasoning answers, dropping what it does not know", () => {
    const d = readDetail({
      status: "completed",
      track: "general",
      fit: [
        { type: "license", value: "B", met: "no", evidence: "yoʻq" },
        { type: "skill", value: "1C", met: "surely" },
        { type: "age", value: "20" },
        null,
      ],
      test: [
        { competency: "reasoning", correct: 1, answer: 1 },
        { competency: "reasoning", correct: 1, answer: -1 },
        { competency: "selling", correct: 0, answer: 0 },
      ],
    })!;
    expect(d.trackCode).toBe("general");
    expect(d.fit.map((f) => [f.type, f.met])).toEqual([
      ["license", "no"],
      ["skill", "unknown"],
    ]);
    expect(reasoningResult(d.test)).toEqual({ right: 1, total: 2 });
    expect(reasoningResult([])).toBeNull();
    expect(readDetail({ status: "completed" })!.fit).toEqual([]);
  });
});
