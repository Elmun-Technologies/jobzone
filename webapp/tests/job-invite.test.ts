import { describe, expect, it } from "vitest";

import {
  decodeJobInvite,
  encodeJobInvite,
  INVITE_MAX_ENCODED,
  missingInviteFields,
  normalizeMoney,
  parseInviteRows,
} from "@/lib/job-invite";

const CAT = "3f2b8c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";

describe("vacancy invite links", () => {
  it("round-trips a full invite, Cyrillic and apostrophes included", () => {
    const invite = {
      title: "Omborchi — ночная смена",
      categoryId: CAT,
      city: "Toshkent",
      addressText: "Yunusobod, 4-kvartal",
      salaryMin: "5000000",
      salaryMax: "7000000",
      salaryPeriod: "month" as const,
      jobType: "full_time" as const,
      schedulePattern: "6_1" as const,
      nightShift: true,
      contactPhone: "+998 90 123 45 67",
      description:
        "Tushlik bepul, ish kiyimi beriladi. Qo'shimcha: o'z vaqtida.",
      requirements: "Ma'suliyat",
    };
    const encoded = encodeJobInvite(invite);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeJobInvite(encoded)).toEqual(invite);
  });

  it("ignores garbage, oversized and title-less values", () => {
    expect(decodeJobInvite(null)).toBeNull();
    expect(decodeJobInvite("not base64!")).toBeNull();
    expect(decodeJobInvite("x".repeat(INVITE_MAX_ENCODED + 1))).toBeNull();
    const noTitle = Buffer.from(JSON.stringify({ c: CAT })).toString(
      "base64url",
    );
    expect(decodeJobInvite(noTitle)).toBeNull();
    const array = Buffer.from("[1,2]").toString("base64url");
    expect(decodeJobInvite(array)).toBeNull();
  });

  it("drops unknown keys and values that fail their checks", () => {
    const raw = Buffer.from(
      JSON.stringify({
        t: "  Kassir  ",
        c: "not-a-uuid",
        s0: "5 000 000",
        s1: "1e9",
        sc: "9_9",
        j: "ceo",
        n: "yes",
        ph: "<script>",
        companyId: CAT,
        status: "open",
      }),
    ).toString("base64url");
    expect(decodeJobInvite(raw)).toEqual({ title: "Kassir" });
  });

  it("keeps salaryMax only when it is not below salaryMin", () => {
    const raw = Buffer.from(
      JSON.stringify({ t: "Kuryer", s0: "8000000", s1: "6000000" }),
    ).toString("base64url");
    expect(decodeJobInvite(raw)).toEqual({
      title: "Kuryer",
      salaryMin: "8000000",
    });
  });

  it("caps long text", () => {
    const encoded = encodeJobInvite({
      title: "T",
      description: "a".repeat(5000),
    });
    expect(decodeJobInvite(encoded)?.description).toHaveLength(2000);
  });

  it("reads money the way people type it", () => {
    expect(normalizeMoney("4 500 000")).toBe("4500000");
    expect(normalizeMoney("4500000 so'm")).toBe("4500000");
    expect(normalizeMoney("4,5 mln")).toBe("4500000");
    expect(normalizeMoney("6 млн")).toBe("6000000");
    expect(normalizeMoney("kelishiladi")).toBe("");
  });

  it("says which required fields are missing", () => {
    expect(missingInviteFields({ title: "Kassir" })).toEqual([
      "categoryId",
      "city",
      "salaryMin",
    ]);
    expect(
      missingInviteFields({
        title: "Kassir",
        categoryId: CAT,
        city: "Buxoro",
        salaryMin: "4000000",
      }),
    ).toEqual([]);
  });

  it("parses spreadsheet rows, skipping a header and matching categories", () => {
    const cats = [{ id: CAT, name: "Logistika va ombor" }];
    const text = [
      "Lavozim\tKategoriya\tShahar\tDan\tGacha\tTelefon\tTavsif",
      "Omborchi\tlogistika VA  ombor\tToshkent\t5 000 000\t7 mln\t+998901234567\t6/1\tтушлик",
      "Kassir\tSavdo\tBuxoro\t4000000",
      "",
    ].join("\n");
    const rows = parseInviteRows(text, cats);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      row: 2,
      invite: {
        title: "Omborchi",
        categoryId: CAT,
        city: "Toshkent",
        salaryMin: "5000000",
        salaryMax: "7000000",
        contactPhone: "+998901234567",
        description: "6/1 тушлик",
      },
    });
    expect(missingInviteFields(rows[0].invite)).toEqual([]);
    expect(rows[1].category).toBe("Savdo");
    expect(missingInviteFields(rows[1].invite)).toEqual(["categoryId"]);
  });

  it("accepts semicolon-separated CSV too", () => {
    const rows = parseInviteRows(
      "Kuryer;Logistika va ombor;Samarqand;6000000",
      [{ id: CAT, name: "Logistika va ombor" }],
    );
    expect(rows[0].invite).toMatchObject({
      title: "Kuryer",
      city: "Samarqand",
    });
  });
});
