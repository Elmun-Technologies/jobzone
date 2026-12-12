import type { Metadata } from "next";

import { ActionNote } from "@/components/admin/action-note";
import { ConfirmSubmit } from "@/components/admin/confirm-submit";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Pagination } from "@/components/admin/pagination";
import { ReadKeyMissing } from "@/components/admin/read-key-missing";
import { StatusBadge, type BadgeTone } from "@/components/admin/status-badge";
import {
  getAdminPlans,
  getAdminSubscriptionSettings,
  getAdminSubscriptions,
} from "@/lib/admin/data/subscriptions";
import { adminStrings } from "@/lib/admin/strings";
import { pickParam } from "@/lib/admin/search-params";
import {
  describeEntitlements,
  subscriptionState,
} from "@/lib/admin/subscription-plans";
import type { AdminPlanRow, AdminSubscriptionRow } from "@/lib/admin/types";
import {
  grantSubscription,
  revokeSubscription,
  setPlan,
  setSubscriptionSettings,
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
const thClass =
  "text-muted-foreground px-4 py-3 text-xs font-semibold tracking-wide uppercase";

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
};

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
      <div className="border-border overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-border bg-muted/50 border-b text-left">
              <th className={thClass}>{s.plan}</th>
              <th className={thClass}>{s.gives}</th>
              <th className={thClass}>{s.price}</th>
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => {
              const paid = p.rank > 0;
              const gives = describeEntitlements(p.entitlements);
              return (
                <tr
                  key={p.code}
                  className="border-border border-b align-top last:border-b-0"
                >
                  <td className="px-4 py-3">
                    <p className="text-foreground font-medium">{p.name}</p>
                    <p className="text-muted-foreground font-mono text-xs">
                      {p.code}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {gives.length > 0 ? (
                      <ul className="text-foreground list-disc space-y-0.5 pl-4 text-xs">
                        {gives.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <form
                      action={setPlan}
                      className="flex min-w-64 flex-col gap-2"
                    >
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
                        </>
                      ) : (
                        <p className="text-muted-foreground text-xs">
                          {s.free}
                        </p>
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
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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

  const [settings, plans, list] = await Promise.all([
    getAdminSubscriptionSettings(),
    getAdminPlans(),
    getAdminSubscriptions(page),
  ]);
  if (!settings || !plans || !list) return <ReadKeyMissing />;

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
          className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_200px_90px_minmax(0,1fr)_auto]"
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
