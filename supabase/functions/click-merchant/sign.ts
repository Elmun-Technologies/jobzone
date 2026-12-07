// Click SHOP-API callback signature (https://docs.click.uz/click-api-request/),
// extracted from index.ts so it can be unit-tested.
//
//   Prepare  (action 0): md5(click_trans_id + service_id + SECRET_KEY +
//                            merchant_trans_id + amount + action + sign_time)
//   Complete (action 1): the same, with merchant_prepare_id after
//                        merchant_trans_id.

import { md5Hex } from "../_shared/md5.ts";
import { timingSafeEqual } from "../_shared/timing-safe.ts";

export interface ClickSignInput {
  clickTransId: string;
  serviceId: string;
  secret: string;
  merchantTransId: string;
  merchantPrepareId: string;
  amount: string;
  action: string;
  signTime: string;
}

export function clickSign(i: ClickSignInput): string {
  const prepareId = i.action === "1" ? i.merchantPrepareId : "";
  return md5Hex(
    i.clickTransId + i.serviceId + i.secret + i.merchantTransId + prepareId +
      i.amount + i.action + i.signTime,
  );
}

/** True when [signString] is the signature Click should have sent. */
export function clickSignValid(i: ClickSignInput, signString: string): boolean {
  return timingSafeEqual(clickSign(i), signString.toLowerCase());
}
