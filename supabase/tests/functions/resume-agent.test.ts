import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  agentSchema, applyReply, cleanDraft, cleanMessages, MAX_QUESTIONS, onlyStatedFigures, systemPrompt, turnContent,
} from "../../functions/_shared/resume-agent.ts";
import { validResumeFile } from "../../functions/_shared/resume-file.ts";

const draft = cleanDraft({
  positions: ["Sotuvchi"],
  skills: ["Kassa"],
  experiences: [
    { title: "Sotuvchi", companyName: "Korzinka", startYear: 2021, endYear: 2023, description: "• Kassada ishladim" },
    { title: "Yuk tashuvchi", companyName: "Bozor" },
  ],
});
const reply = (extra: Record<string, unknown> = {}) => ({
  fullName: "", positions: [], experienceLevel: "", summary: "", skills: [], experiences: [], educations: [],
  certificates: [], languages: [], expectedSalary: 0, question: "Nima qilgansiz?", options: [], done: false, ...extra,
});

describe("the résumé agent", () => {
  it("adds and improves, and never loses what was there", () => {
    const step = applyReply(draft, reply({
      skills: ["kassa", "1C"],
      experiences: [
        { ref: 0, title: "Sotuvchi-kassir", companyName: "", startYear: 0, startMonth: 0, endYear: 0, endMonth: 0, current: false, description: "• Kuniga 200 mijozga xizmat koʻrsatdim" },
        { ref: 7, title: "Haydovchi", companyName: "Yandex", startYear: 2024, startMonth: 3, endYear: 2025, endMonth: 1, current: true, description: "" },
      ],
      languages: [{ code: "ru", level: "b1_b2" }, { code: "en", level: "wow" }],
    }), "Kuniga 200 ta mijoz kelardi. Hozir Yandexda haydovchiman", 1);
    assert.deepEqual(step.draft.skills, ["Kassa", "1C"]);
    assert.equal(step.draft.experiences.length, 3);
    assert.equal(step.draft.experiences[0].title, "Sotuvchi-kassir");
    assert.equal(step.draft.experiences[0].companyName, "Korzinka");
    assert.equal(step.draft.experiences[0].startYear, 2021);
    assert.equal(step.draft.experiences[1].title, "Yuk tashuvchi");
    assert.equal(step.draft.experiences[2].endYear, null);
    assert.deepEqual(step.draft.languages, { ru: "b1_b2" });
    assert.deepEqual(step.draft.positions, ["Sotuvchi"]);
  });

  it("drops figures the person never gave", () => {
    assert.equal(
      onlyStatedFigures("• 5 000 000 soʻmlik kassa yuritdim\n• Savdoni 30% oshirdim\n• Tovar qabul qildim", "kassada 5000000 som boʻlardi"),
      "• 5 000 000 soʻmlik kassa yuritdim\n• Tovar qabul qildim",
    );
    const step = applyReply(draft, reply({ summary: "3 yil sotuvchiman. 1000 mijozim bor." }), "3 yil ishlaganman", 1);
    assert.equal(step.draft.summary, "3 yil sotuvchiman.");
  });

  it("keeps contacts and document numbers out, both ways", () => {
    const step = applyReply(draft, reply({ summary: "Qoʻngʻiroq qiling +998 90 123 45 67 yoki a@b.uz. Sotuvchiman." }), null, 1);
    assert.doesNotMatch(step.draft.summary, /998|@/);
    const [m] = cleanMessages([{ role: "person", text: "Telefonim 90 123 45 67, pasport AA1234567" }]);
    assert.doesNotMatch(m.text, /123 45|1234567/);
    assert.deepEqual(cleanMessages([{ role: "system", text: "x" }, null, "y"]), []);
  });

  it("finishes: on request, without a question, and after the last one", () => {
    assert.equal(applyReply(draft, reply(), "x", 1).done, false);
    assert.equal(applyReply(draft, reply({ done: true }), "x", 1).question, "");
    assert.equal(applyReply(draft, reply({ question: " " }), "x", 1).done, true);
    assert.equal(applyReply(draft, reply({ options: ["1"] }), "x", MAX_QUESTIONS).done, true);
  });

  it("takes a name only from a file, and survives junk", () => {
    assert.equal(applyReply(draft, reply({ fullName: "Ali Valiyev" }), null, 0).fullName, "Ali Valiyev");
    assert.equal(applyReply(draft, reply({ fullName: "Ali" }), "x", 0).fullName, undefined);
    assert.deepEqual(applyReply(draft, { experiences: "x", skills: 5, question: 1 }, "x", 0).draft, draft);
    assert.equal(cleanDraft({ expectedSalary: "5 000 000" }).expectedSalary, 5_000_000);
    assert.equal(cleanDraft({ expectedSalary: 5 }).expectedSalary, null);
  });

  it("sends a strict schema and a prompt with the rules", () => {
    const strict = (s: any): void => {
      if (s.type === "object") {
        assert.equal(s.additionalProperties, false);
        assert.deepEqual(s.required, Object.keys(s.properties));
        Object.values(s.properties).forEach(strict);
      }
      if (s.items) strict(s.items);
    };
    strict(agentSchema);
    assert.match(systemPrompt("uz", false, 0), /Never add a duty/);
    assert.match(systemPrompt("ru", true, 7), /1 more question\./);
    assert.match(turnContent(draft, [], true), /uploaded/);
  });

  it("reads PDF and photos only", () => {
    const b64 = (s: string) => Buffer.from(s, "latin1").toString("base64");
    assert.equal(validResumeFile(b64("%PDF-1.7 xxxxxxxxxxxxxxxxxxxx"), "application/pdf"), true);
    assert.equal(validResumeFile(b64("PK\x03\x04 a docx file here...."), "application/pdf"), false);
  });
});
