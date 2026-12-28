import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ActionNote } from "@/components/admin/action-note";
import { ModerationForm } from "@/components/admin/moderation-form";
import { ReadKeyMissing } from "@/components/admin/read-key-missing";
import { EmptyState } from "@/components/ui/states";
import {
  DAILY_CHANNEL,
  suggestChannelPlacement,
} from "@/lib/admin/channel-suggest";
import { getAdminCategories } from "@/lib/admin/data/categories";
import { getTelegramBotStatus } from "@/lib/admin/data/telegram-bot";
import {
  getAdminTelegramChannels,
  getChannelDelivery,
} from "@/lib/admin/data/telegram-channels";
import { adminStrings } from "@/lib/admin/strings";
import { pickParam } from "@/lib/admin/search-params";
import type {
  AdminChannelDelivery,
  AdminTelegramBotStatus,
  AdminTelegramChannelRow,
} from "@/lib/admin/types";
import {
  dismissTelegramChannel,
  reconnectTelegramBot,
  setTelegramChannelActive,
  upsertTelegramChannel,
} from "@/lib/actions/admin/telegram-channels";
import { requireAdmin } from "@/lib/auth/require-admin";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/category-label";
import { groupNumber } from "@/lib/format";
import { UZ_REGIONS } from "@/lib/uz-regions";

export const metadata: Metadata = { title: adminStrings.nav.telegramChannels };

// Session-gated admin page — render per request (see categories/page.tsx).
export const dynamic = "force-dynamic";

const s = adminStrings.telegramChannels;

const inputClass =
  "border-border bg-background text-foreground placeholder:text-muted-foreground h-9 min-w-0 rounded-lg border px-2.5 text-xs focus-visible:outline-none";
const buttonClass =
  "border-border bg-background text-foreground hover:bg-muted h-9 rounded-full border px-4 text-xs font-semibold";
const thClass =
  "text-muted-foreground px-4 py-3 text-xs font-semibold tracking-wide uppercase";

type Category = { id: string; name: string };

/** The bot can post: it is an admin with the right, or nothing is known yet. */
function botCanPost(c: AdminTelegramChannelRow): boolean {
  return (
    !c.botStatus || c.botStatus === "administrator" || c.botStatus === "creator"
  );
}

function channelHandle(c: AdminTelegramChannelRow): string {
  if (c.username) return `@${c.username}`;
  return c.chatId;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("uz-UZ", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Tashkent",
      });
}

/** How much of what belongs in the channel is there. */
function Delivery({ d }: { d: AdminChannelDelivery | undefined }) {
  if (!d) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="space-y-1 text-xs">
      <p className="text-foreground">
        {s.sent(groupNumber(d.sent), groupNumber(d.sentToday))}
      </p>
      <p className="text-muted-foreground">
        {d.queued > 0 ? s.queued(groupNumber(d.queued)) : s.allSent}
      </p>
      {d.failed > 0 ? (
        <p className="text-destructive">{s.failed(groupNumber(d.failed))}</p>
      ) : null}
      {d.lastSentAt ? (
        <p className="text-muted-foreground">
          {s.lastSent}: {formatDate(d.lastSentAt)}
        </p>
      ) : null}
      {d.error ? (
        <p className="text-destructive max-w-60 break-words">
          {s.deliveryError}: {d.error}. {s.deliveryErrorHint}
        </p>
      ) : null}
    </div>
  );
}

function CategorySelect({
  categories,
  defaultValue,
}: {
  categories: Category[];
  defaultValue: string;
}) {
  return (
    <select
      name="categoryId"
      defaultValue={defaultValue}
      className={inputClass}
    >
      <option value="">{s.allCategories}</option>
      <option value={DAILY_CHANNEL}>{s.daily}</option>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {categoryLabel("uz", { name: c.name })}
        </option>
      ))}
    </select>
  );
}

function RegionSelect({ defaultValue }: { defaultValue: string }) {
  return (
    <select name="region" defaultValue={defaultValue} className={inputClass}>
      <option value="">{s.allRegions}</option>
      {UZ_REGIONS.map((r) => (
        <option key={r} value={r}>
          {r}
        </option>
      ))}
    </select>
  );
}

function LangSelect({ defaultValue }: { defaultValue: "uz" | "ru" }) {
  return (
    <select name="lang" defaultValue={defaultValue} className={inputClass}>
      <option value="uz">{s.langUz}</option>
      <option value="ru">{s.langRu}</option>
    </select>
  );
}

function BotCard({
  status,
  locale,
}: {
  status: AdminTelegramBotStatus | null;
  locale: string;
}) {
  const b = s.bot;
  let body: ReactNode;
  if (status === null) {
    body = <p className="text-muted-foreground text-xs">{b.unreachable}</p>;
  } else if (!status.configured) {
    body = (
      <div className="flex flex-col gap-2 text-xs">
        <p className="text-muted-foreground">{b.notConfigured}</p>
        <Link
          href="/admin/integrations"
          className="text-foreground w-fit font-semibold underline underline-offset-4"
        >
          {b.openIntegrations}
        </Link>
      </div>
    );
  } else if (!status.tokenValid) {
    body = <p className="text-destructive text-xs">{b.tokenInvalid}</p>;
  } else {
    body = (
      <div className="flex flex-col gap-2 text-xs">
        <p className="text-foreground text-sm font-medium break-words">
          {status.botUsername ? `@${status.botUsername}` : ""}
          {status.botName ? (
            <span className="text-muted-foreground font-normal">
              {" "}
              · {status.botName}
            </span>
          ) : null}
        </p>
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">{b.webhook}:</span>
          <span
            className={
              status.webhookConnected
                ? "rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-400"
                : "bg-destructive/10 text-destructive rounded-full px-2 py-0.5 font-semibold"
            }
          >
            {status.webhookConnected ? b.connected : b.notConnected}
          </span>
          {status.pendingUpdates > 0 ? (
            <span className="text-muted-foreground">
              {b.pending(status.pendingUpdates)}
            </span>
          ) : null}
        </p>
        {status.lastError || status.error ? (
          <p className="text-muted-foreground break-words">
            {b.lastError}: {status.error ?? status.lastError}
            {status.lastErrorAt && !status.error
              ? ` (${formatDate(status.lastErrorAt)})`
              : ""}
          </p>
        ) : null}
        <p className="text-muted-foreground">{b.howTo}</p>
      </div>
    );
  }
  return (
    <div className="border-border bg-card mb-6 flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="text-foreground mb-2 text-sm font-semibold">{b.title}</p>
        {body}
      </div>
      {status?.configured && status.tokenValid ? (
        <form action={reconnectTelegramBot} className="shrink-0">
          <input type="hidden" name="locale" value={locale} />
          <button type="submit" className={buttonClass}>
            {b.reconnect}
          </button>
        </form>
      ) : null}
    </div>
  );
}

function PendingChannel({
  channel,
  categories,
  locale,
}: {
  channel: AdminTelegramChannelRow;
  categories: Category[];
  locale: string;
}) {
  const guess = suggestChannelPlacement({
    title: channel.title,
    username: channel.username,
  });
  return (
    <li className="border-border bg-card rounded-xl border p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-foreground min-w-0 text-sm font-semibold break-words">
          {channel.title ?? channelHandle(channel)}
          <span className="text-muted-foreground ml-2 text-xs font-normal">
            {channelHandle(channel)}
          </span>
        </p>
        <p className="text-muted-foreground text-xs">
          {s.addedAt}: {formatDate(channel.createdAt)}
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <form
          action={upsertTelegramChannel}
          className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end"
        >
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="id" value={channel.id} />
          <input type="hidden" name="chatId" value={channel.chatId} />
          <input type="hidden" name="title" value={channel.title ?? ""} />
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.category}</span>
            <CategorySelect
              categories={categories}
              defaultValue={guess.daily ? DAILY_CHANNEL : ""}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.region}</span>
            <RegionSelect defaultValue={guess.region ?? ""} />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.lang}</span>
            <LangSelect defaultValue={guess.lang} />
          </label>
          <button
            type="submit"
            className="bg-primary text-primary-foreground h-9 rounded-full px-4 text-xs font-semibold hover:opacity-90"
          >
            {s.approve}
          </button>
        </form>
        <ModerationForm
          action={dismissTelegramChannel}
          fields={{ locale, id: channel.id }}
          label={s.dismiss}
        />
      </div>
    </li>
  );
}

export default async function AdminTelegramChannelsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const sp = await searchParams;

  const [channels, categories, bot, delivery] = await Promise.all([
    getAdminTelegramChannels(),
    getAdminCategories(),
    getTelegramBotStatus(),
    getChannelDelivery(),
  ]);
  if (channels === null || categories === null) return <ReadKeyMissing />;

  const pending = channels.filter((c) => c.pending);
  const live = channels.filter((c) => !c.pending);
  const notice = pickParam(sp.notice);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
          {adminStrings.nav.telegramChannels}
        </h1>
      </div>
      <p className="text-muted-foreground mb-5 max-w-2xl text-xs">{s.hint}</p>
      {notice === "err" ? (
        <ActionNote error={adminStrings.actionFailed} />
      ) : null}
      {notice === "bot-ok" ? <ActionNote ok={s.bot.reconnected} /> : null}
      {notice === "bot-err" ? (
        <ActionNote error={s.bot.reconnectFailed} />
      ) : null}

      <BotCard status={bot} locale={locale} />

      {pending.length > 0 ? (
        <section className="mb-6">
          <p className="text-foreground mb-1 text-sm font-semibold">
            {s.pendingTitle} ({pending.length})
          </p>
          <p className="text-muted-foreground mb-3 max-w-2xl text-xs">
            {s.pendingHint}
          </p>
          <ul className="flex flex-col gap-3">
            {pending.map((c) => (
              <PendingChannel
                key={c.id}
                channel={c}
                categories={categories}
                locale={locale}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {/* New mapping */}
      <div className="border-border bg-card mb-6 rounded-xl border p-4">
        <p className="text-foreground mb-3 text-sm font-semibold">
          {s.newTitle}
        </p>
        <form
          action={upsertTelegramChannel}
          className="grid grid-cols-2 gap-2 sm:grid-cols-6 sm:items-end"
        >
          <input type="hidden" name="locale" value={locale} />
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.category}</span>
            <CategorySelect categories={categories} defaultValue="" />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.region}</span>
            <RegionSelect defaultValue="" />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.lang}</span>
            <LangSelect defaultValue="uz" />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.chatId}</span>
            <input name="chatId" required className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.title}</span>
            <input name="title" className={inputClass} />
          </label>
          <button type="submit" className={buttonClass}>
            {s.add}
          </button>
        </form>
      </div>

      {/* Existing mappings */}
      <div className="border-border overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-border bg-muted/50 border-b text-left">
              <th className={thClass}>{s.category}</th>
              <th className={thClass}>{s.region}</th>
              <th className={thClass}>{s.chatId}</th>
              <th className={thClass}>{s.lang}</th>
              <th className={thClass}>{s.delivery}</th>
              <th className={thClass}>{s.actions}</th>
            </tr>
          </thead>
          <tbody>
            {live.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8">
                  <EmptyState title={adminStrings.empty} />
                </td>
              </tr>
            ) : (
              live.map((c) => (
                <tr
                  key={c.id}
                  className="border-border border-b align-top last:border-b-0"
                >
                  <td className="px-4 py-3">
                    <p className="text-foreground font-medium">
                      {c.daily
                        ? s.daily
                        : c.categoryName
                          ? categoryLabel("uz", { name: c.categoryName })
                          : s.allCategories}
                    </p>
                    {c.title ? (
                      <p className="text-muted-foreground text-xs">{c.title}</p>
                    ) : null}
                    {!botCanPost(c) && c.botStatus ? (
                      <p className="text-destructive mt-1 text-xs">
                        {s.botLost(c.botStatus)}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">{c.region ?? s.allRegions}</td>
                  <td className="px-4 py-3 break-all">{channelHandle(c)}</td>
                  <td className="px-4 py-3">
                    {c.lang === "ru" ? s.langRu : s.langUz}
                  </td>
                  <td className="px-4 py-3">
                    {c.isActive ? (
                      <Delivery d={delivery.get(c.chatId)} />
                    ) : (
                      s.inactive
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <ModerationForm
                      action={setTelegramChannelActive}
                      fields={{
                        locale,
                        id: c.id,
                        active: c.isActive ? "0" : "1",
                      }}
                      label={c.isActive ? s.deactivate : s.activate}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
