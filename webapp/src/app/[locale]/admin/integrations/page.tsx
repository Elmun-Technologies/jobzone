import type { Metadata } from "next";

import { ActionNote } from "@/components/admin/action-note";
import { ConfirmSubmit } from "@/components/admin/confirm-submit";
import { adminInputClass } from "@/components/admin/form-field";
import { StatusBadge } from "@/components/admin/status-badge";
import { EmptyState } from "@/components/ui/states";
import {
  checkIntegrationKey,
  clearIntegrationKey,
  saveClaudeModel,
  saveIntegrationKey,
} from "@/lib/actions/admin/integrations";
import {
  type AdminIntegrationRow,
  getAdminIntegrations,
  getClaudeModel,
} from "@/lib/admin/data/integrations";
import {
  asCheckCode,
  CLAUDE_MODELS,
  CLAUDE_USES,
  type ClaudeModelId,
  type ClaudeUse,
  costPer1000Posts,
  INTEGRATION_GROUPS,
  integrationState,
  isClaudeModel,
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
  isPublic,
}: {
  notice: string;
  check: string | undefined;
  bot: string | null;
  formatHint: string;
  isPublic: boolean;
}) {
  if (notice === "empty")
    return <ActionNote error={isPublic ? s.emptyPublic : s.empty} />;
  if (notice === "format") return <ActionNote error={formatHint} />;
  if (notice === "rejected") return <ActionNote error={s.rejected} />;
  if (notice === "cleared")
    return <ActionNote ok={isPublic ? s.clearedPublic : s.cleared} />;
  if (notice === "saved_plain") return <ActionNote ok={s.savedPlain} />;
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

const modelName = (id: ClaudeModelId) =>
  CLAUDE_MODELS.find((m) => m.id === id)?.name ?? id;

/** The line a model change leaves above the model list. */
function ModelNotice({
  notice,
  model,
  check,
}: {
  notice: string;
  model: ClaudeModelId | null;
  check: string | undefined;
}) {
  if (!model) return null;
  if (notice === "model_denied") {
    return <ActionNote error={s.model.denied(modelName(model))} />;
  }
  if (notice !== "model") return null;
  const saved = s.model.saved(modelName(model));
  if (check === "nokey") return <ActionNote ok={`${saved} ${s.model.nokey}`} />;
  const code = asCheckCode(check);
  if (code === "ok") return <ActionNote ok={saved} />;
  const result = code ? s.checkResult[code] : s.checkResult.unknown;
  return <ActionNote error={`${saved} ${result}`} />;
}

function ModelCard({
  use,
  current,
  locale,
  notice,
}: {
  use: ClaudeUse;
  current: ClaudeModelId;
  locale: string;
  notice: React.ReactNode;
}) {
  return (
    <section className="border-border bg-card rounded-xl border p-5">
      <h3 className="text-foreground text-lg font-bold">
        {s.model.title[use]}
      </h3>
      <p className="text-muted-foreground mt-2 text-sm">{s.model.hint[use]}</p>
      {notice}
      <form action={saveClaudeModel} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="use" value={use} />
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{s.model.title[use]}</legend>
          {CLAUDE_MODELS.map((m) => (
            <label
              key={m.id}
              className="border-border has-[:checked]:border-primary flex cursor-pointer gap-3 rounded-lg border p-3"
            >
              <input
                type="radio"
                name="model"
                value={m.id}
                defaultChecked={m.id === current}
                className="mt-1 shrink-0"
              />
              <span className="min-w-0">
                <span className="text-foreground flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {m.name}
                  {m.id === current ? (
                    <StatusBadge tone="ok">{s.model.current}</StatusBadge>
                  ) : null}
                </span>
                <span className="text-muted-foreground mt-1 block text-sm">
                  {s.model.what[m.id]}
                </span>
                <span className="text-muted-foreground mt-1 block text-xs">
                  {s.model.price(String(m.input), String(m.output))}
                  {use === "import"
                    ? ` · ${s.model.perPosts(String(costPer1000Posts(m.id)))}`
                    : null}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        {use === "import" ? (
          <p className="text-muted-foreground text-xs">
            {s.model.estimateNote}
          </p>
        ) : null}
        <div>
          <button
            type="submit"
            className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-full px-5 py-2 text-sm font-semibold"
          >
            {s.model.save}
          </button>
        </div>
      </form>
    </section>
  );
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
  const isPublic = row.entry.kind === "public";
  const checkable = row.entry.checkable;
  const canCheck = checkable && state !== "none";
  const saveLabel = checkable
    ? state === "panel"
      ? s.replace
      : s.save
    : state === "panel" && !isPublic
      ? s.replaceOnly
      : s.saveOnly;

  return (
    <section className="border-border bg-card rounded-xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-foreground text-lg font-bold">{copy.title}</h3>
        <StatusBadge tone={state === "none" ? "warn" : "ok"}>
          {s.state[state]}
        </StatusBadge>
      </div>
      <p className="text-muted-foreground mt-2 text-sm">{copy.what}</p>
      <p className="text-muted-foreground mt-2 text-sm">{copy.where}</p>

      {state === "panel" && !isPublic && row.endsWith ? (
        <p className="text-foreground mt-3 text-sm font-medium break-words">
          {s.savedLine(
            row.endsWith,
            row.updatedByName,
            row.updatedAt ? formatDate(row.updatedAt) : "",
          )}
        </p>
      ) : null}
      {state === "panel" && isPublic ? (
        <p className="text-muted-foreground mt-3 text-sm break-words">
          {s.savedLinePublic(
            row.updatedByName,
            row.updatedAt ? formatDate(row.updatedAt) : "",
          )}
        </p>
      ) : null}
      {state === "env" ? (
        <p className="text-muted-foreground mt-3 text-sm">
          {isPublic ? s.envLinePublic : s.envLine}
        </p>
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
        {isPublic ? (
          <input
            // Remount on a new saved value, so the field shows it.
            key={row.publicValue ?? ""}
            id={inputId}
            name="value"
            type="text"
            required
            autoComplete="off"
            spellCheck={false}
            defaultValue={row.publicValue ?? ""}
            placeholder={copy.placeholder}
            className={adminInputClass}
          />
        ) : (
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
        )}
        <div>
          <button
            type="submit"
            className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-full px-5 py-2 text-sm font-semibold"
          >
            {saveLabel}
          </button>
        </div>
      </form>

      {canCheck || state === "panel" ? (
        <div className="border-border mt-4 flex flex-wrap gap-2 border-t pt-4">
          {canCheck ? (
            <form action={checkIntegrationKey}>
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="name" value={row.name} />
              <button type="submit" className={buttonClass}>
                {s.check}
              </button>
            </form>
          ) : null}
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

  const [rows, agentsModel, importModel] = await Promise.all([
    getAdminIntegrations(),
    getClaudeModel("agents"),
    getClaudeModel("import"),
  ]);
  const currentModel = { agents: agentsModel, import: importModel };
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
  const noticeModel = pickParam(sp.model);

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

      <div className="flex flex-col gap-8">
        {INTEGRATION_GROUPS.map((group) => {
          const groupRows = rows.filter((r) => r.entry.group === group);
          if (groupRows.length === 0) return null;
          return (
            <section key={group} aria-labelledby={`group-${group}`}>
              <h2
                id={`group-${group}`}
                className="text-foreground text-xl font-bold"
              >
                {s.groups[group].title}
              </h2>
              <p className="text-muted-foreground mt-1 mb-3 text-sm">
                {s.groups[group].hint}
              </p>
              <div className="flex flex-col gap-4">
                {groupRows.map((row) => [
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
                          isPublic={row.entry.kind === "public"}
                        />
                      ) : null
                    }
                  />,
                  row.name === "anthropic_api_key"
                    ? CLAUDE_USES.map((use) => (
                        <ModelCard
                          key={`claude-model-${use}`}
                          use={use}
                          current={currentModel[use]}
                          locale={locale}
                          notice={
                            pickParam(sp.use) === use ? (
                              <ModelNotice
                                notice={notice}
                                model={
                                  isClaudeModel(noticeModel)
                                    ? noticeModel
                                    : null
                                }
                                check={check}
                              />
                            ) : null
                          }
                        />
                      ))
                    : null,
                ])}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
