"use client";

import { Gift, ShieldCheck, Tag } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useActionState,
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import {
  checkPromo,
  paySubscription,
  startTrial,
  type SubscriptionActionState,
} from "@/lib/actions/subscription";
import type { PlanOffer } from "@/lib/data/plan-offers";
import { groupNumber, keepFiguresTogether, uzsLabel } from "@/lib/format";
import { normalizePromo, type PayProvider } from "@/lib/subscriptions";
import { cn } from "@/lib/utils";

/** Recheck on foregrounding as well as at expiry. Browser timers can be
 * paused in background tabs and cannot safely schedule more than 24 days. */
function useExpired(deadline?: string) {
  const until = deadline ? Date.parse(deadline) : Infinity;
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!Number.isFinite(until)) return () => {};
      let timer: number;
      const check = () => {
        window.clearTimeout(timer);
        const remaining = until - Date.now();
        if (remaining <= 0) notify();
        else
          timer = window.setTimeout(check, Math.min(remaining, 2_000_000_000));
      };
      check();
      document.addEventListener("visibilitychange", check);
      return () => {
        window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", check);
      };
    },
    [until],
  );
  return useSyncExternalStore(
    subscribe,
    () => !(Date.now() < until),
    () => false,
  );
}

type Quote = { code: string; percent: number; amount: number };

/**
 * The checkout's right column: the free trial (when this person may still
 * take it), then the payment method, the promo code and the pay button. The
 * price shown is only a preview — the database prices the order again.
 */
export function CheckoutForm({
  plan,
  priceUzs,
  offer,
  trialDays,
  providers,
  walletBalanceUzs,
}: {
  plan: string;
  priceUzs: number;
  offer?: PlanOffer;
  /** 0 when the plan has no trial or this person already had one. */
  trialDays: number;
  providers: PayProvider[];
  /** Employers only; null hides the Hamyon option. */
  walletBalanceUzs: number | null;
}) {
  const t = useTranslations("tariffs");
  const locale = useLocale();
  const money = (n: number) =>
    keepFiguresTogether(`${groupNumber(n)} ${uzsLabel(locale)}`);

  const methods: PayProvider[] = [
    ...providers,
    ...(walletBalanceUzs !== null ? (["wallet"] as const) : []),
  ];
  const [provider, setProvider] = useState<PayProvider | null>(
    methods[0] ?? null,
  );

  // A manual choice, including clearing a code, survives refreshed offers.
  const automatic =
    offer?.planCode === plan && offer.listPrice === priceUzs ? offer : null;
  const [edited, setEdited] = useState<string | null>(null);
  const [checked, setChecked] = useState<Quote | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checking, startChecking] = useTransition();
  const revision = useRef(0);
  const promoInput = edited ?? automatic?.code ?? "";
  const code = normalizePromo(promoInput);
  const deadline = automatic?.code === code ? automatic.validUntil : undefined;
  const expired = useExpired(deadline);
  const quote =
    edited === null && automatic
      ? {
          code: automatic.code,
          percent: automatic.percentOff,
          amount: automatic.amount,
        }
      : checked?.code === code
        ? checked
        : null;
  const promo = expired || promoError || checking ? null : quote;
  const total = promo ? promo.amount : priceUzs;
  const needsCheck = !!code && !promo;

  function editCode(value: string) {
    revision.current++;
    setEdited(value.toUpperCase().slice(0, 32));
    setChecked(null);
    setPromoError(null);
  }

  // Recheck the selected price before submitting an order, including a
  // manual code with no published expiry. The payment RPC validates again.
  async function validate(
    value: string,
    version: number,
  ): Promise<Quote | null> {
    const result = await checkPromo(plan, value).catch(() => null);
    if (version !== revision.current) return null;
    const amount = result?.amountUzs;
    const percent = result?.percentOff;
    if (deadline && Date.parse(deadline) <= Date.now()) {
      setPromoError(t("errors.promoExpired"));
    } else if (!result?.ok) {
      setPromoError(t(`errors.${result?.error ?? "unknown"}`));
    } else if (
      amount === undefined ||
      percent === undefined ||
      !Number.isSafeInteger(amount) ||
      !Number.isInteger(percent) ||
      amount < 1 ||
      amount >= priceUzs ||
      percent < 1 ||
      percent > 99 ||
      amount !== Math.max(1, Math.round((priceUzs * (100 - percent)) / 100))
    ) {
      setPromoError(t("checkout.priceChanged"));
    } else {
      return { code: value, percent, amount };
    }
    return null;
  }

  const [payState, payAction, paying] = useActionState<
    SubscriptionActionState,
    FormData
  >(async (prev, data) => {
    if (checking || needsCheck || data.get("promo") !== (promo?.code ?? ""))
      return {};
    if (promo) {
      const fresh = await validate(promo.code, revision.current);
      if (!fresh) return {};
      if (fresh.amount !== promo.amount || fresh.percent !== promo.percent) {
        setPromoError(t("checkout.priceChanged"));
        return {};
      }
    }
    const result = await paySubscription(prev, data);
    if (promo && result.error?.startsWith("promo")) {
      setPromoError(t(`errors.${result.error}`));
      return {};
    }
    return result;
  }, {});
  const [trialState, trialAction, starting] = useActionState<
    SubscriptionActionState,
    FormData
  >(startTrial, {});

  function applyPromo() {
    if (!code || checking || paying || starting || expired || promo) return;
    const version = ++revision.current;
    setPromoError(null);
    setChecked(null);
    startChecking(async () => {
      const result = await validate(code, version);
      if (result) {
        setEdited(code);
        setChecked(result);
      }
    });
  }

  const label = (p: PayProvider) =>
    p === "wallet" ? t("checkout.wallet") : t(`checkout.${p}`);
  const desc = (p: PayProvider) =>
    p === "wallet" && walletBalanceUzs !== null
      ? `${t("checkout.walletDesc")} · ${money(walletBalanceUzs)}`
      : t(`checkout.${p}Desc`);

  return (
    <div className="grid gap-4">
      {trialDays > 0 ? (
        <form
          action={trialAction}
          className="bg-card border-primary rounded-[28px] border p-6"
        >
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="plan" value={plan} />
          <div className="flex items-start gap-3">
            <Gift
              aria-hidden="true"
              className="text-primary-ink mt-0.5 size-6 shrink-0"
            />
            <div>
              <h2 className="text-foreground text-lg font-bold">
                {t("checkout.trialTitle", { days: trialDays })}
              </h2>
              <p className="text-muted-foreground mt-1 text-sm">
                {t("checkout.trialBody")}
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={starting || paying || checking}
            className={cn(
              buttonVariants({ variant: "primary", size: "lg" }),
              "mt-4 w-full",
            )}
          >
            {t("checkout.trialCta")}
          </button>
          {trialState.error ? (
            <p role="alert" className="text-destructive mt-3 text-sm">
              {t(`errors.${trialState.error}`)}
            </p>
          ) : null}
          <p className="text-muted-foreground mt-4 text-center text-sm">
            {t("checkout.or")}
          </p>
        </form>
      ) : null}

      <form
        action={payAction}
        className="bg-card border-border rounded-[28px] border p-6"
      >
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="plan" value={plan} />
        <input type="hidden" name="promo" value={promo?.code ?? ""} />

        <h2 className="text-foreground text-[clamp(1.5rem,3vw,1.9rem)] leading-tight font-light tracking-[-0.045em]">
          {t("checkout.method")}
        </h2>

        {methods.length === 0 ? (
          <p className="text-muted-foreground mt-4 text-sm">
            {t("checkout.noProviders")}
          </p>
        ) : (
          <fieldset
            disabled={paying || starting}
            className="divide-border mt-2 divide-y"
          >
            <legend className="sr-only">{t("checkout.method")}</legend>
            {methods.map((p) => (
              <label
                key={p}
                className="flex cursor-pointer items-center gap-3 py-3.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block text-[15px] font-semibold">
                    {label(p)}
                  </span>
                  <span className="text-muted-foreground block text-sm">
                    {desc(p)}
                  </span>
                </span>
                <input
                  type="radio"
                  name="provider"
                  value={p}
                  checked={provider === p}
                  onChange={() => setProvider(p)}
                  className="accent-primary size-5"
                />
              </label>
            ))}
          </fieldset>
        )}

        <div className="border-border mt-3 border-t pt-4">
          <label
            htmlFor="promo-input"
            className="text-foreground flex items-center gap-2 text-sm font-semibold"
          >
            <Tag aria-hidden="true" className="text-primary-ink size-4" />
            {t("checkout.promo")}
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="promo-input"
              value={promoInput}
              disabled={paying || starting}
              onChange={(e) => editCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyPromo();
                }
              }}
              placeholder={t("checkout.promoPlaceholder")}
              autoComplete="off"
              className="border-border bg-background text-foreground focus-visible:ring-ring h-11 min-w-0 flex-1 rounded-full border px-4 text-sm uppercase outline-none focus-visible:ring-2"
            />
            <button
              type="button"
              onClick={applyPromo}
              disabled={
                checking || starting || paying || !code || !!promo || expired
              }
              className={cn(
                buttonVariants({ variant: "outline", size: "md" }),
                "min-w-0 shrink-0",
              )}
            >
              {t("checkout.promoApply")}
            </button>
          </div>
          <div aria-live="polite" className="mt-2 space-y-1 text-sm">
            {promo && (
              <p className="text-primary-ink font-semibold">
                {t("checkout.promoApplied", { percent: promo.percent })}
              </p>
            )}
            {promo && deadline && (
              <p className="text-muted-foreground">
                {t("checkout.offerUntil", {
                  date: new Intl.DateTimeFormat(locale, {
                    timeZone: "Asia/Tashkent",
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(deadline)),
                })}
              </p>
            )}
            {expired || promoError ? (
              <p role="alert" className="text-destructive">
                {expired ? t("errors.promoExpired") : promoError}
              </p>
            ) : checking ? (
              <p>{t("checkout.checking")}</p>
            ) : needsCheck ? (
              <p>{t("checkout.applyFirst")}</p>
            ) : null}
          </div>
          {code && (
            <button
              className="text-muted-foreground hover:text-foreground mt-2 text-sm underline"
              type="button"
              onClick={() => editCode("")}
              disabled={paying || starting}
            >
              {t("checkout.removePromo")}
            </button>
          )}
        </div>

        <dl className="border-border mt-4 grid gap-1.5 border-t pt-4 text-sm">
          {promo ? (
            <>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  {t("checkout.listPrice")}
                </dt>
                <dd className="text-foreground tabular-nums">
                  {money(priceUzs)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  {t("checkout.discount")}
                </dt>
                <dd className="text-foreground tabular-nums">
                  −{money(priceUzs - promo.amount)}
                </dd>
              </div>
            </>
          ) : null}
          <div className="flex justify-between text-base font-bold">
            <dt className="text-foreground">{t("checkout.total")}</dt>
            <dd className="text-foreground tabular-nums">{money(total)}</dd>
          </div>
        </dl>

        <button
          type="submit"
          disabled={paying || starting || checking || needsCheck || !provider}
          className={cn(
            buttonVariants({ variant: "primary", size: "lg" }),
            "mt-4 w-full",
          )}
        >
          {t("checkout.pay", { amount: money(total) })}
        </button>
        {payState.error ? (
          <p role="alert" className="text-destructive mt-3 text-sm">
            {t(`errors.${payState.error}`)}
          </p>
        ) : null}

        <p className="text-muted-foreground mt-4 flex gap-2 text-xs leading-relaxed">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t("checkout.cardSafe")}
        </p>
        <p className="text-muted-foreground mt-2 text-center text-xs">
          {t.rich("checkout.offer", {
            link: (chunks) => (
              <Link href="/terms" className="text-foreground underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </form>
    </div>
  );
}
