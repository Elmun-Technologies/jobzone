/** A rate per day is neither the contract length nor the payout frequency.
 * Include unknown periods in the ordinary feed so old negotiable jobs survive.
 * A bare neq would discard SQL NULL. This expression must be applied before
 * limits and counts, even for a local RPC or a paginated map. */
export const REGULAR_PAY_FILTER = "salary_period.neq.day,salary_period.is.null";
