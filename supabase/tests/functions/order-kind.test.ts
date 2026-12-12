import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { orderKindOf } from "../../functions/_shared/order-kind.ts";

describe("gateway order kind", () => {
  it("records each kind gateway_order can return", () => {
    assert.equal(orderKindOf("promotion"), "promotion");
    assert.equal(orderKindOf("topup"), "topup");
    assert.equal(orderKindOf("subscription"), "subscription");
  });

  it("files anything else as a promotion order", () => {
    // The payment_transactions check constraint accepts only the three kinds,
    // so an unknown one must never reach the insert as-is.
    assert.equal(orderKindOf("gift"), "promotion");
    assert.equal(orderKindOf(""), "promotion");
    assert.equal(orderKindOf(null), "promotion");
    assert.equal(orderKindOf(undefined), "promotion");
  });
});
