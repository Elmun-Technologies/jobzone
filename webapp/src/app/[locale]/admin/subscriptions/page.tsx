import type { Metadata } from "next";

import { ActionNote } from "@/components/admin/action-note";
import { ConfirmSubmit } from "@/components/admin/confirm-submit";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Pagination } from "@/components/admin/pagination";
import { PromoVisibility } from "@/components/admin/promo-visibility";
import { ReadKeyMissing } from "@/components/admin/read-key-missing";
import { StatusBadge, type BadgeTone } from "@/components/admin/status-badge";
import {
  getAdminAiScreening,
  getAdminPlans,
  getAdminPromoCodes,
  getAdminSubscriptionSettings,
  getAdminSubscriptions,
} from "@/lib/admin/data/subscriptions";
import { adminStrings } from "@/lib/admin/strings";
import { formatPacks } from "@/lib/ai-screening";
import { pickParam } from "@/lib/admin/search-params";
import {
  describeEntitlements,
  subscriptionState,
} from "@/lib/admin/subscription-plans";
import type {
  AdminPlanRow,
  AdminPromoRow,
  AdminSubscriptionRow,
} from "@/lib/admin/types";
import {
  grantSubscription,
  revokeSubscription,
  setAiScreening,
  setPlan,
  setPromoActive,
  setSubscriptionSettings,
  upsertPromoCode,
} from "@/lib/actions/admin/subscriptions";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate, groupNumber } from "@/lib/format";

export const metadata: Metadata = { title: adminStrings.nav.subscriptions };

// Session-gated admin page — render per request (the getCurrentUser() try/catch
// swallows the cookies() dynamic signal; without this Next would prerender one
// shared copy).
export const dynamic = "force-dynamic";

const s = adminStrings.subscriptions;

const inputClass =
  "border-border bg-background text-foreground placeholder:text-muted-foreground h-9 rounded-lg border px-2.5 text-sm focus-visible:outline-none";
const headClass =
  "text-muted-foreground text-xs font-semibold tracking-wide uppercase";

const STATE: Record<
  ReturnType<typeof subscriptionState>,
  { tone: BadgeTone; label: string }
> = {
  running: { tone: "ok", label: s.stateRunning },
  queued: { tone: "warn", label: s.stateQueued },
  ended: { tone: "muted", label: s.stateEnded },
  cancelled: { tone: "destructive", label: s.stateCancelled },
};

const SOURCE: Record<string, string> = {
  gateway: s.sourceGateway,
  wallet: s.sourceWallet,
  admin: s.sourceAdmin,
  trial: s.sourceTrial,
};

// Three columns on a wide screen; on a phone each plan stacks (name, what it
// gives, the form) instead of squeezing a table into 390 px.
const planGrid =
  "grid grid-cols-1 gap-3 px-4 py-3 lg:grid-cols-[200px_minmax(0,1fr)_280px] lg:gap-6";

function PlanTable({
  title,
  plans,
  locale,
}: {
  title: string;
  plans: AdminPlanRow[];
  locale: string;
}) {
  return (
    <section className="mt-8">
      <h2 className="text-foreground mb-3 text-lg font-bold">{title}</h2>
      <div className="border-border overflow-hidden rounded-xl border">
        <div
          className={`${planGrid} border-border bg-muted/50 hidden border-b lg:grid`}
        >
          <span className={headClass}>{s.plan}</span>
          <span className={headClass}>{s.gives}</span>
          <span className={headClass}>{s.price}</span>
        </div>
        {plans.map((p) => {
          const paid = p.rank > 0;
          const gives = describeEntitlements(p.entitlements);
          return (
            <div
              key={p.code}
              className={`${planGrid} border-border border-b text-sm last:border-b-0`}
            >
              <div>
                <p className="text-foreground font-medium">{p.name}</p>
                <p className="text-muted-foreground font-mono text-xs">
                  {p.code}
                </p>
              </div>
              <div>
                {gives.length > 0 ? (
                  <ul className="text-foreground list-disc space-y-0.5 pl-4 text-xs">
                    {gives.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  "—"
                )}
              </div>
              <form action={setPlan} className="flex flex-col gap-2">
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="code" value={p.code} />
                {paid ? (
                  <>
                    <input type="hidden" name="paid" value="1" />
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        name="priceUzs"
                        type="number"
                        min={1}
                        step={1}
                        required
                        defaultValue={p.priceUzs}
                        aria-label={s.price}
                        className={`${inputClass} w-32`}
                      />
                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          name="isActive"
                          value="1"
                          defaultChecked={p.isActive}
                          className="size-4"
                        />
                        {s.active}
                      </label>
                    </div>
                    <label className="flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground">
                        {s.trialDays}
                      </span>
                      <input
                        name="trialDays"
                        type="number"
                        min={0}
                        max={30}
                        step={1}
                        defaultValue={p.trialDays}
                        title={s.trialHint}
                        className={`${inputClass} w-20`}
                      />
                    </label>
                  </>
                ) : (
                  <p className="text-muted-foreground text-xs">{s.free}</p>
                )}
                <details>
                  <summary className="text-muted-foreground cursor-pointer text-xs">
                    {s.editEntitlements}
                  </summary>
                  <textarea
                    name="entitlements"
                    rows={6}
                    spellCheck={false}
                    defaultValue={JSON.stringify(p.entitlements, null, 2)}
                    className="border-border bg-background text-foreground mt-2 w-full rounded-lg border p-2 font-mono text-xs focus-visible:outline-none"
                  />
                  <p className="text-muted-foreground mt-1 text-xs">
                    {s.entitlementsHint}
                  </p>
                </details>
                <div>
                  <button
                    type="submit"
                    className="border-border bg-background text-foreground hover:bg-muted h-9 rounded-full border px-3 text-xs font-semibold"
                  >
                    {adminStrings.save}
                  </button>
                </div>
              </form>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default async function AdminSubscriptionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const sp = await searchParams;
  const page = Math.max(1, Number(pickParam(sp.page)) || 1);

  const [settings, plans, list, promos, ai] = await Promise.all([
    getAdminSubscriptionSettings(),
    getAdminPlans(),
    getAdminSubscriptions(page),
    getAdminPromoCodes(),
    getAdminAiScreening(),
  ]);
  if (!settings || !plans || !list || !promos || !ai) {
    return <ReadKeyMissing />;
  }

  const notice = pickParam(sp.notice);
  const now = new Date();
  const paidPlans = plans.filter((p) => p.rank > 0);

  const columns: Column<AdminSubscriptionRow>[] = [
    {
      key: "user",
      header: s.user,
      render: (r) => (
        <div className="min-w-0">
          <p className="text-foreground font-medium">{r.userName}</p>
          <p className="text-muted-foreground font-mono text-xs">
            {r.userContact ?? "—"}
          </p>
        </div>
      ),
    },
    {
      key: "plan",
      header: s.plan,
      className: "font-mono text-xs",
      render: (r) => r.planCode,
    },
    {
      key: "period",
      header: s.period,
      className: "whitespace-nowrap",
      render: (r) => `${formatDate(r.startsAt)} – ${formatDate(r.endsAt)}`,
    },
    {
      key: "source",
      header: s.source,
      render: (r) => SOURCE[r.source] ?? r.source,
    },
    {
      key: "state",
      header: adminStrings.finance.status,
      render: (r) => {
        const state = STATE[subscriptionState(r, now)];
        return <StatusBadge tone={state.tone}>{state.label}</StatusBadge>;
      },
    },
    {
      key: "actions",
      header: "Amallar",
      render: (r) => {
        const state = subscriptionState(r, now);
        if (state !== "running" && state !== "queued") return "—";
        return (
          <form action={revokeSubscription} className="flex items-center gap-2">
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="id" value={r.id} />
            <input
              name="reason"
              type="text"
              required
              maxLength={200}
              placeholder={adminStrings.finance.reason}
              className={`${inputClass} w-40 text-xs`}
            />
            <ConfirmSubmit size="sm" variant="outline">
              {s.revoke}
            </ConfirmSubmit>
          </form>
        );
      },
    },
  ];

  return (
    <div>
      <h1 className="text-foreground mb-5 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {adminStrings.nav.subscriptions}
      </h1>

      {notice === "saved" ? <ActionNote ok={s.saved} /> : null}
      {notice === "granted" ? <ActionNote ok={s.granted} /> : null}
      {notice === "promo" ? <ActionNote ok={s.promoSaved} /> : null}
      {notice === "nouser" ? <ActionNote error={s.userNotFound} /> : null}
      {notice === "err" ? (
        <ActionNote error={adminStrings.actionFailed} />
      ) : null}

      {/* The master switch and the numbers behind "premium". */}
      <section className="border-border bg-card mt-4 max-w-2xl rounded-xl border p-5">
        <h2 className="text-foreground text-lg font-bold">{s.switchTitle}</h2>
        <p className="text-muted-foreground mt-1 mb-4 text-sm">
          {s.switchHint}
        </p>
        <form action={setSubscriptionSettings} className="flex flex-col gap-4">
          <input type="hidden" name="locale" value={locale} />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="enabled"
              value="1"
              defaultChecked={settings.enabled}
              className="size-4"
            />
            <span className="text-foreground text-sm font-medium">
              {s.enabled}
            </span>
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-foreground text-sm font-medium">
                {s.premiumSalary}
              </span>
              <input
                name="premiumSalaryUzs"
                type="number"
                min={0}
                step={1}
                required
                defaultValue={settings.premiumSalaryUzs}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-foreground text-sm font-medium">
                {s.earlyAccessHours}
              </span>
              <input
                name="earlyAccessHours"
                type="number"
                min={0}
                max={720}
                step={1}
                required
                defaultValue={settings.earlyAccessHours}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-foreground text-sm font-medium">
                {s.usdRate}
              </span>
              <input
                name="usdUzs"
                type="number"
                min={1}
                step={1}
                required
                defaultValue={settings.usdUzs}
                className={inputClass}
              />
            </label>
          </div>
          <div>
            <ConfirmSubmit>{adminStrings.save}</ConfirmSubmit>
          </div>
        </form>
      </section>

      {/* AI screening: its own switch, sold through the employer plans
          (`ai_screening` in a plan's entitlements) and the Hamyon packs. */}
      <section className="border-border bg-card mt-4 max-w-2xl rounded-xl border p-5">
        <h2 className="text-foreground text-lg font-bold">{s.aiTitle}</h2>
        <p className="text-muted-foreground mt-1 mb-4 text-sm">{s.aiHint}</p>
        <form action={setAiScreening} className="flex flex-col gap-4">
          <input type="hidden" name="locale" value={locale} />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="enabled"
              value="1"
              defaultChecked={ai.enabled}
              className="size-4"
            />
            <span className="text-foreground text-sm font-medium">
              {s.enabled}
            </span>
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-foreground text-sm font-medium">
                {s.aiPilot}
              </span>
              <input
                name="pilotMonthly"
                type="number"
                min={0}
                step={1}
                required
                defaultValue={ai.pilotMonthly}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-foreground text-sm font-medium">
                {s.aiPacks}
              </span>
              <input
                name="packs"
                type="text"
                defaultValue={formatPacks(ai.packs)}
                placeholder="10=50000, 50=200000"
                className={`${inputClass} font-mono`}
              />
            </label>
          </div>
          <p className="text-muted-foreground text-xs">{s.aiPacksHint}</p>
          <div>
            <ConfirmSubmit>{adminStrings.save}</ConfirmSubmit>
          </div>
        </form>
      </section>

      <PlanTable
        title={s.plansSeeker}
        plans={plans.filter((p) => p.audience === "seeker")}
        locale={locale}
      />
      <PlanTable
        title={s.plansEmployer}
        plans={plans.filter((p) => p.audience === "employer")}
        locale={locale}
      />

      {/* A plan without a payment: trial, partner, support. */}
      <section className="border-border bg-card mt-8 rounded-2xl border p-4">
        <h2 className="text-foreground text-sm font-semibold">
          {s.grantTitle}
        </h2>
        <p className="text-muted-foreground mt-1 text-xs">{s.grantHint}</p>
        <form
          action={grantSubscription}
          className="mt-3 grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_280px_90px_minmax(0,1fr)_auto]"
        >
          <input type="hidden" name="locale" value={locale} />
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">
              {s.userContact}
            </span>
            <input
              name="contact"
              type="text"
              required
              maxLength={120}
              placeholder="+998901234567"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">{s.plan}</span>
            <select name="planCode" required className={inputClass}>
              {paidPlans.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.audience === "seeker"
                    ? adminStrings.mod.seeker
                    : adminStrings.mod.employer}
                  {" · "}
                  {p.name} ({groupNumber(p.priceUzs)})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">{s.days}</span>
            <input
              name="days"
              type="number"
              min={1}
              max={366}
              step={1}
              required
              defaultValue={30}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">
              {adminStrings.finance.reason}
            </span>
            <input
              name="reason"
              type="text"
              required
              maxLength={200}
              className={inputClass}
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              className="bg-primary text-primary-foreground h-9 rounded-full px-4 text-xs font-semibold"
            >
              {s.grant}
            </button>
          </div>
        </form>
      </section>

      {promos === "unavailable" ? (
        <section id="promokodlar" className="mt-8">
          <h2 className="text-foreground text-lg font-bold">{s.promoTitle}</h2>
          <ActionNote error={adminStrings.loadError} />
        </section>
      ) : (
        <PromoSection
          promos={promos}
          plans={paidPlans}
          locale={locale}
          notice={notice}
          now={now.getTime()}
        />
      )}

      <section className="mt-8">
        <h2 className="text-foreground mb-3 text-lg font-bold">
          {s.periodsTitle}
        </h2>
        <DataTable columns={columns} rows={list.rows} rowKey={(r) => r.id} />
        <Pagination
          pathname="/admin/subscriptions"
          page={page}
          hasNext={list.hasNext}
          query={{}}
        />
      </section>
    </div>
  );
}

function PromoSection({
  promos,
  plans,
  locale,
  notice,
  now,
}: {
  promos: AdminPromoRow[];
  notice: string | undefined;
  now: number;
  plans: AdminPlanRow[];
  locale: string;
}) {
  const columns: Column<AdminPromoRow>[] = [
    {
      key: "code",
      header: s.promoCode,
      render: (r) => (
        <div className="min-w-0">
          <p className="text-foreground font-mono font-semibold">{r.code}</p>
          {r.note ? (
            <p className="text-muted-foreground text-xs">{r.note}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "percent",
      header: s.promoPercent,
      render: (r) => `${r.percentOff}%`,
    },
    {
      key: "who",
      header: s.promoAudience,
      className: "text-xs",
      render: (r) =>
        r.planCode ??
        (r.audience === "seeker"
          ? adminStrings.mod.seeker
          : r.audience === "employer"
            ? adminStrings.mod.employer
            : s.promoAny),
    },
    {
      key: "uses",
      header: s.promoUses,
      className: "tabular-nums",
      render: (r) =>
        `${r.uses}${r.maxRedemptions ? ` / ${r.maxRedemptions}` : ""}`,
    },
    {
      key: "until",
      header: s.promoUntil,
      className: "whitespace-nowrap text-xs",
      render: (r) => (r.validUntil ? formatDate(r.validUntil) : "—"),
    },
    {
      key: "state",
      header: adminStrings.finance.status,
      render: (r) => (
        <form action={setPromoActive} className="flex items-center gap-2">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="code" value={r.code} />
          <input type="hidden" name="active" value={r.isActive ? "0" : "1"} />
          <StatusBadge tone={r.isActive ? "ok" : "muted"}>
            {r.isActive ? s.promoOn : s.promoOff}
          </StatusBadge>
          <button
            type="submit"
            className="border-border text-foreground hover:bg-muted h-8 rounded-full border px-3 text-xs font-semibold"
          >
            {r.isActive ? s.promoDisable : s.promoEnable}
          </button>
        </form>
      ),
    },
    {
      key: "public",
      header: s.promoVisibility,
      render: (row) => (
        <PromoVisibility promo={row} locale={locale} now={now} />
      ),
    },
  ];

  return (
    <section
      id="promokodlar"
      className="ph-no-capture ph-no-record ym-hide-content mt-8 scroll-mt-20"
    >
      <h2 className="text-foreground text-lg font-bold">{s.promoTitle}</h2>
      {notice === "visibility" && <ActionNote ok={s.promoVisibilitySaved} />}
      {notice === "promoErr" && (
        <ActionNote error={adminStrings.actionFailed} />
      )}
      {notice === "promoIneligible" && (
        <ActionNote error={s.promoNotEligible} />
      )}
      <p className="text-muted-foreground mt-1 mb-3 max-w-3xl text-sm">
        {s.promoHint}
      </p>
      <p className="text-muted-foreground mb-3 max-w-3xl text-sm">
        {s.promoPublicHint}
      </p>
      <form
        action={upsertPromoCode}
        className="border-border bg-card grid grid-cols-1 gap-2 rounded-2xl border p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <input type="hidden" name="locale" value={locale} />
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{s.promoCode}</span>
          <input
            name="code"
            required
            pattern="[A-Za-z0-9_\-]{3,32}"
            maxLength={32}
            placeholder="YOLLA20"
            className={`${inputClass} font-mono uppercase`}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">
            {s.promoPercent}
          </span>
          <input
            name="percentOff"
            type="number"
            min={1}
            max={99}
            step={1}
            required
            defaultValue={20}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">
            {s.promoAudience}
          </span>
          <select name="audience" className={inputClass} defaultValue="">
            <option value="">{s.promoAny}</option>
            <option value="seeker">{adminStrings.mod.seeker}</option>
            <option value="employer">{adminStrings.mod.employer}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{s.promoPlan}</span>
          <select name="planCode" className={inputClass} defaultValue="">
            <option value="">{s.promoAnyPlan}</option>
            {plans.map((p) => (
              <option key={p.code} value={p.code}>
                {p.audience === "seeker"
                  ? adminStrings.mod.seeker
                  : adminStrings.mod.employer}
                {" · "}
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{s.promoMax}</span>
          <input
            name="maxRedemptions"
            type="number"
            min={1}
            step={1}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{s.promoUntil}</span>
          <input name="validUntil" type="date" className={inputClass} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{s.promoNote}</span>
          <input name="note" maxLength={200} className={inputClass} />
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            className="bg-primary text-primary-foreground h-9 rounded-full px-4 text-xs font-semibold"
          >
            {s.promoCreate}
          </button>
        </div>
      </form>
      <div className="mt-3">
        {promos.length === 0 ? (
          <p className="text-muted-foreground text-sm">{s.promoEmpty}</p>
        ) : (
          <DataTable columns={columns} rows={promos} rowKey={(r) => r.code} />
        )}
      </div>
    </section>
  );
}
