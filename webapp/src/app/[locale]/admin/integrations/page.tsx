import type { Metadata } from "next";

import { ActionNote } from "@/components/admin/action-note";
import { ConfirmSubmit } from "@/components/admin/confirm-submit";
import { adminInputClass } from "@/components/admin/form-field";
import { StatusBadge } from "@/components/admin/status-badge";
import { EmptyState } from "@/components/ui/states";
import {
  checkIntegrationKey,
  clearIntegrationKey,
  saveIntegrationKey,
} from "@/lib/actions/admin/integrations";
import {
  type AdminIntegrationRow,
  getAdminIntegrations,
} from "@/lib/admin/data/integrations";
import {
  asCheckCode,
  integrationState,
  isIntegrationName,
  safeBotUsername,
} from "@/lib/admin/integrations";
import { pickParam } from "@/lib/admin/search-params";
import { adminStrings } from "@/lib/admin/strings";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: adminStrings.nav.integrations };

// Session-gated admin page — render per request (the getCurrentUser() try/catch
// swallows the cookies() dynamic signal; without this Next would prerender one
// shared copy).
export const dynamic = "force-dynamic";

const s = adminStrings.integrations;

const buttonClass =
  "border-border text-foreground hover:bg-muted rounded-full border px-4 py-2 text-sm font-semibold";

/** The line a finished action leaves above the key it was about. */
function Notice({
  notice,
  check,
  bot,
  formatHint,
}: {
  notice: string;
  check: string | undefined;
  bot: string | null;
  formatHint: string;
}) {
  if (notice === "empty") return <ActionNote error={s.empty} />;
  if (notice === "format") return <ActionNote error={formatHint} />;
  if (notice === "rejected") return <ActionNote error={s.rejected} />;
  if (notice === "cleared") return <ActionNote ok={s.cleared} />;
  if (notice !== "saved" && notice !== "checked") return null;

  const code = asCheckCode(check);
  const result =
    code === "ok"
      ? bot
        ? s.checkResult.okBot(bot)
        : s.checkResult.ok
      : code
        ? s.checkResult[code]
        : s.checkResult.unknown;
  const text = notice === "saved" ? `${s.saved} ${result}` : result;
  // Saved and working is the only plain success; everything else needs the
  // admin to do something, so it is shown as a problem.
  return code === "ok" ? <ActionNote ok={text} /> : <ActionNote error={text} />;
}

function IntegrationCard({
  row,
  locale,
  notice,
}: {
  row: AdminIntegrationRow;
  locale: string;
  notice: React.ReactNode;
}) {
  const copy = s.items[row.name];
  const state = integrationState(row.isSet, row.source);
  const inputId = `key-${row.name}`;

  return (
    <section className="border-border bg-card rounded-xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-foreground text-lg font-bold">{copy.title}</h2>
        <StatusBadge tone={state === "none" ? "warn" : "ok"}>
          {s.state[state]}
        </StatusBadge>
      </div>
      <p className="text-muted-foreground mt-2 text-sm">{copy.what}</p>
      <p className="text-muted-foreground mt-2 text-sm">{copy.where}</p>

      {state === "panel" && row.endsWith ? (
        <p className="text-foreground mt-3 text-sm font-medium break-words">
          {s.savedLine(
            row.endsWith,
            row.updatedByName,
            row.updatedAt ? formatDate(row.updatedAt) : "",
          )}
        </p>
      ) : null}
      {state === "env" ? (
        <p className="text-muted-foreground mt-3 text-sm">{s.envLine}</p>
      ) : null}

      {notice}

      <form action={saveIntegrationKey} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="name" value={row.name} />
        <label
          htmlFor={inputId}
          className="text-foreground text-sm font-medium"
        >
          {copy.field}
        </label>
        <input
          id={inputId}
          name="value"
          type="password"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder={copy.placeholder}
          className={adminInputClass}
        />
        <div>
          <button
            type="submit"
            className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-full px-5 py-2 text-sm font-semibold"
          >
            {state === "panel" ? s.replace : s.save}
          </button>
        </div>
      </form>

      {state !== "none" ? (
        <div className="border-border mt-4 flex flex-wrap gap-2 border-t pt-4">
          <form action={checkIntegrationKey}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="name" value={row.name} />
            <button type="submit" className={buttonClass}>
              {s.check}
            </button>
          </form>
          {state === "panel" ? (
            <form action={clearIntegrationKey}>
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="name" value={row.name} />
              <ConfirmSubmit
                variant="outline"
                size="sm"
                confirmLabel={s.removeConfirm}
                className="rounded-full"
              >
                {s.remove}
              </ConfirmSubmit>
            </form>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export default async function AdminIntegrationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const sp = await searchParams;

  const rows = await getAdminIntegrations();
  if (!rows) {
    return (
      <EmptyState
        headingLevel={1}
        title={adminStrings.nav.integrations}
        description={s.unavailable}
      />
    );
  }

  const notice = pickParam(sp.notice) ?? "";
  const about = pickParam(sp.name);
  const check = pickParam(sp.check);
  const bot = safeBotUsername(pickParam(sp.bot));

  return (
    <div className="max-w-3xl">
      <h1 className="text-foreground mb-5 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {adminStrings.nav.integrations}
      </h1>
      <p className="text-muted-foreground mb-5 text-sm">{s.hint}</p>
      {notice === "err" ? (
        <div className="mb-5">
          <ActionNote error={adminStrings.actionFailed} />
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        {rows.map((row) => (
          <IntegrationCard
            key={row.name}
            row={row}
            locale={locale}
            notice={
              isIntegrationName(about) && about === row.name ? (
                <Notice
                  notice={notice}
                  check={check}
                  bot={bot}
                  formatHint={s.items[row.name].formatHint}
                />
              ) : null
            }
          />
        ))}
      </div>
    </div>
  );
}
