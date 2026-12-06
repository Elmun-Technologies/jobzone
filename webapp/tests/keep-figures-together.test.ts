import { describe, expect, it } from "vitest";

import { keepFiguresTogether } from "@/lib/format";

const NB = " ";

describe("keepFiguresTogether", () => {
  it("binds digit groups and the currency, leaves the range break", () => {
    expect(keepFiguresTogether("6 000 000 - 8 000 000 so'm")).toBe(
      `6${NB}000${NB}000 - 8${NB}000${NB}000${NB}so'm`,
    );
  });

  it("keeps a period suffix breakable after the slash", () => {
    expect(keepFiguresTogether("150 000 so'm / kun")).toBe(
      `150${NB}000${NB}so'm / kun`,
    );
  });

  it("leaves a USD amount and plain text alone where there is no figure", () => {
    expect(keepFiguresTogether("$1 200+")).toBe(`$1${NB}200+`);
    expect(keepFiguresTogether("Kelishiladi")).toBe("Kelishiladi");
  });
});
