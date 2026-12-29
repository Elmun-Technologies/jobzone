import {
  BadgeCheck,
  BarChart3,
  Bot,
  KeyRound,
  type LucideIcon,
  Mail,
  Map as MapIcon,
  MapPin,
  Send,
  Sparkles,
} from "lucide-react";
import type { Metadata } from "next";

import { TelegramLinkCard } from "@/components/account/telegram-link-card";
import { ActionNote } from "@/components/admin/action-note";
import { ConfirmSubmit } from "@/components/admin/confirm-submit";
import { adminInputClass } from "@/components/admin/form-field";
import { IntegrationTile } from "@/components/admin/integration-tile";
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
  type IntegrationName,
  integrationState,
  isClaudeModel,
  isClaudeUse,
  isIntegrationName,
  safeBotUsername,
} from "@/lib/admin/integrations";
import { pickParam } from "@/lib/admin/search-params";
import { adminStrings } from "@/lib/admin/strings";
import { requireAdmin } from "@/lib/auth/require-admin";
import { getTelegramLinkState } from "@/lib/data/telegram-link";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: adminStrings.nav.integrations };

// Session-gated admin page — render per request (the getCurrentUser() try/catch
// swallows the cookies() dynamic signal; without this Next would prerender one
// shared copy).
export const dynamic = "force-dynamic";

const s = adminStrings.integrations;

const ICONS: Record<IntegrationName, LucideIcon> = {
  anthropic_api_key: Sparkles,
  glm_api_key: Sparkles,
  telegram_bot_token: Bot,
  telegram_gateway_token: KeyRound,
  resend_api_key: Mail,
  yandex_maps_key: MapIcon,
  yandex_geocoder_key: MapPin,
  yandex_metrika_id: BarChart3,
  google_analytics_id: BarChart3,
  meta_pixel_id: BarChart3,
  google_site_verification: BadgeCheck,
  yandex_verification: BadgeCheck,
  bing_verification: BadgeCheck,
};

const buttonClass =
  "border-border text-foreground hover:bg-muted rounded-full border px-4 py-2 text-sm font-semibold";

/** The line a finished action leaves in the dialog of the key it was about. */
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

/** The model choice, under the key in the Claude dialog. */
function ModelForm({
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
    <section className="border-border mt-5 border-t pt-5">
      <h3 className="text-foreground font-bold">{s.model.title[use]}</h3>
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

/** One key's dialog: what it does, where to get it, its form. */
function KeySettings({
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
    <>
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
    </>
  );
}

/** What a connected card says is set. */
function tileDetail(
  row: AdminIntegrationRow,
  models: Record<ClaudeUse, ClaudeModelId>,
): string | null {
  const state = integrationState(row.isSet, row.source);
  if (state === "none") return null;
  if (row.name === "anthropic_api_key") {
    return [...new Set(CLAUDE_USES.map((u) => modelName(models[u])))].join(
      " · ",
    );
  }
  if (state === "env") return s.fromServer;
  return row.publicValue ?? (row.endsWith ? s.keyEnds(row.endsWith) : null);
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

  const [rows, telegram, agentsModel, importModel] = await Promise.all([
    getAdminIntegrations(),
    getTelegramLinkState(),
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
  const noticeUse = pickParam(sp.use);

  const tiles = [
    {
      connected: telegram.linked,
      node: (
        <IntegrationTile
          title={s.myTelegram.title}
          short={s.myTelegram.short}
          detail={telegram.username ? `@${telegram.username}` : null}
          connected={telegram.linked}
          icon={<Send />}
          // The settings page's "link Telegram" button leads straight here.
          startOpen={about === "my_telegram"}
        >
          <TelegramLinkCard
            locale={locale}
            state={telegram}
            intro={s.myTelegram.intro}
          />
        </IntegrationTile>
      ),
      key: "my_telegram",
    },
    ...rows.map((row) => {
      const copy = s.items[row.name];
      const Icon = ICONS[row.name];
      const connected = integrationState(row.isSet, row.source) !== "none";
      const isClaude = row.name === "anthropic_api_key";
      const isAbout = isIntegrationName(about) && about === row.name;
      return {
        key: row.name as string,
        connected,
        node: (
          <IntegrationTile
            title={copy.title}
            short={copy.short}
            detail={tileDetail(row, currentModel)}
            connected={connected}
            icon={<Icon />}
            startOpen={isAbout || (isClaude && isClaudeUse(noticeUse))}
          >
            <KeySettings
              row={row}
              locale={locale}
              notice={
                isAbout ? (
                  <Notice
                    notice={notice}
                    check={check}
                    bot={bot}
                    formatHint={copy.formatHint}
                    isPublic={row.entry.kind === "public"}
                  />
                ) : null
              }
            />
            {isClaude
              ? CLAUDE_USES.map((use) => (
                  <ModelForm
                    key={use}
                    use={use}
                    current={currentModel[use]}
                    locale={locale}
                    notice={
                      noticeUse === use ? (
                        <ModelNotice
                          notice={notice}
                          model={
                            isClaudeModel(noticeModel) ? noticeModel : null
                          }
                          check={check}
                        />
                      ) : null
                    }
                  />
                ))
              : null}
          </IntegrationTile>
        ),
      };
    }),
  ];

  return (
    <div className="max-w-6xl">
      <h1 className="text-foreground mb-3 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {adminStrings.nav.integrations}
      </h1>
      <p className="text-muted-foreground mb-6 max-w-3xl text-sm">{s.hint}</p>
      {notice === "err" ? (
        <div className="mb-5">
          <ActionNote error={adminStrings.actionFailed} />
        </div>
      ) : null}
      {rows.some((r) => !r.isSet && r.source === undefined) ? (
        <div className="mb-5">
          <ActionNote error={s.sourcesUnknown} />
        </div>
      ) : null}

      {[true, false].map((connected) => {
        const group = tiles.filter((x) => x.connected === connected);
        const label = connected ? s.connected : s.notConnected;
        return (
          <section key={label} aria-label={label} className="mb-8">
            <h2 className="text-foreground mb-3 text-lg font-bold">
              {label}{" "}
              <span className="text-muted-foreground font-normal">
                {group.length}
              </span>
            </h2>
            {group.length === 0 && !connected ? (
              <p className="text-muted-foreground text-sm">{s.allConnected}</p>
            ) : null}
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {group.map((x) => (
                <li key={x.key}>{x.node}</li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
