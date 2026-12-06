import { describe, expect, it } from "vitest";

import { channelsForJob } from "../../supabase/functions/_shared/channel-routing.ts";

const OMBOR = "cat-ombor";
const TIKUV = "cat-tikuv";

const rows = [
  { chat_id: "@yolla_ish", category_id: null, region: null },
  { chat_id: "@yolla_ombor", category_id: OMBOR, region: null },
  { chat_id: "@yolla_tikuv", category_id: TIKUV, region: null },
  { chat_id: "@yolla_tikuv_andijon", category_id: TIKUV, region: "Andijon" },
  { chat_id: "@yolla_samarqand", category_id: null, region: "Samarqand" },
  { chat_id: "@yolla_andijon", category_id: null, region: "Andijon" },
];

const ids = (r: { chat_id: string }[]) => r.map((c) => c.chat_id);

describe("telegram channel routing (0101)", () => {
  it("posts to the main, trade and region channels", () => {
    expect(
      ids(channelsForJob(rows, { category_id: OMBOR, region: "Samarqand" })),
    ).toEqual(["@yolla_ish", "@yolla_ombor", "@yolla_samarqand"]);
  });

  it("prefers an exact trade + region pair over the trade-wide channel", () => {
    expect(
      ids(channelsForJob(rows, { category_id: TIKUV, region: "Andijon" })),
    ).toEqual(["@yolla_ish", "@yolla_tikuv_andijon", "@yolla_andijon"]);
  });

  it("still reaches the main and region channels without a category", () => {
    expect(
      ids(channelsForJob(rows, { category_id: null, region: "Samarqand" })),
    ).toEqual(["@yolla_ish", "@yolla_samarqand"]);
  });

  it("posts once to a chat id that matches more than one slot", () => {
    const shared = [
      { chat_id: "@same", category_id: null, region: null },
      { chat_id: "@same", category_id: OMBOR, region: null },
    ];
    expect(
      ids(channelsForJob(shared, { category_id: OMBOR, region: null })),
    ).toEqual(["@same"]);
  });

  it("matches nothing when no channel fits", () => {
    expect(
      channelsForJob(
        [{ chat_id: "@x", category_id: TIKUV, region: "Xorazm" }],
        { category_id: OMBOR, region: "Buxoro" },
      ),
    ).toEqual([]);
  });
});
