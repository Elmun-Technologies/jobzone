"use client";

import { Gift, ShieldCheck, Tag } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import {
  checkPromo,
  paySubscription,
  startTrial,
  type SubscriptionActionState,
} from "@/lib/actions/subscription";
import { groupNumber, keepFiguresTogether, uzsLabel } from "@/lib/format";
import { normalizePromo, type PayProvider } from "@/lib/subscriptions";
import { cn } from "@/lib/utils";

/**
 * The checkout's right column: the free trial (when this person may still
 * take it), then the payment method, the promo code and the pay button. The
 * price shown is only a preview — the database prices the order again.
 */
export function CheckoutForm({
  plan,
  priceUzs,
  trialDays,
  providers,
  walletBalanceUzs,
}: {
  plan: string;
  priceUzs: number;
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

  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<{
    code: string;
    percent: number;
    amount: number;
  } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checking, startChecking] = useTransition();
  const total = promo ? promo.amount : priceUzs;

  const [payState, payAction, paying] = useActionState<
    SubscriptionActionState,
    FormData
  >(paySubscription, {});
  const [trialState, trialAction, starting] = useActionState<
    SubscriptionActionState,
    FormData
  >(startTrial, {});

  const applyPromo = () => {
    const code = normalizePromo(promoInput);
    if (!code) return;
    setPromoError(null);
    startChecking(async () => {
      const res = await checkPromo(plan, code);
      if (res.ok && res.amountUzs !== undefined) {
        setPromo({ code, percent: res.percentOff ?? 0, amount: res.amountUzs });
      } else {
        setPromo(null);
        setPromoError(t(`errors.${res.error ?? "unknown"}`));
      }
    });
  };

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
            disabled={starting}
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
          <fieldset className="divide-border mt-2 divide-y">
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
              onChange={(e) =>
                setPromoInput(e.target.value.toUpperCase().slice(0, 32))
              }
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
              disabled={checking || !promoInput.trim()}
              className={cn(
                buttonVariants({ variant: "outline", size: "md" }),
                "min-w-0 shrink-0",
              )}
            >
              {t("checkout.promoApply")}
            </button>
          </div>
          {promo ? (
            <p className="text-primary-ink mt-2 text-sm font-semibold">
              {t("checkout.promoApplied", { percent: promo.percent })}
            </p>
          ) : null}
          {promoError ? (
            <p role="alert" className="text-destructive mt-2 text-sm">
              {promoError}
            </p>
          ) : null}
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
          disabled={paying || !provider}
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
