import { describe, expect, it } from "vitest";

import {
  change,
  periodOf,
  share,
  timelineLabel,
  waitText,
} from "@/lib/admin/insights";

describe("statistics wording", () => {
  it("never divides by nothing", () => {
    expect(share(3, 0)).toBe("—");
    expect(share(1, 1000)).toBe("<1%");
    expect(share(0, 10)).toBe("0%");
    expect(share(1, 3)).toBe("33%");
    expect(change(5, 0)).toBeNull();
    expect(change(5, 10)).toBe("−50%");
    expect(change(15, 10)).toBe("+50%");
  });
  it("reads periods, waits and steps", () => {
    expect(periodOf("7")).toBe(7);
    expect(periodOf("9999")).toBe(30);
    expect(waitText(null)).toBe("—");
    expect(waitText(0.2)).toBe("1 soatdan kam");
    expect(waitText(72)).toBe("3 kun");
    expect(timelineLabel("application_interview")).toBe("Ariza: suhbat");
  });
});
