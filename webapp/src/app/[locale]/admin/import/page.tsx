import type { Metadata } from "next";

import { ActionNote } from "@/components/admin/action-note";
import { ModerationForm } from "@/components/admin/moderation-form";
import { ReadKeyMissing } from "@/components/admin/read-key-missing";
import { StatusBadge } from "@/components/admin/status-badge";
import { EmptyState } from "@/components/ui/states";
import { getAdminCategories } from "@/lib/admin/data/categories";
import {
  getAdminImportFailures,
  getAdminImportQueue,
  getAdminImportRefusal,
  getAdminImportSources,
  getAdminImportStats,
} from "@/lib/admin/data/import";
import { getAdminIntegrations } from "@/lib/admin/data/integrations";
import { orderImportSources } from "@/lib/admin/import-sources";
import { pickParam } from "@/lib/admin/search-params";
import { adminStrings } from "@/lib/admin/strings";
import type { AdminImportedJobRow } from "@/lib/admin/types";
import {
  addImportSources,
  deleteImportSource,
  publishImportedJob,
  rejectImportedJob,
  setImportSourceActive,
  setImportSourceAutoPublish,
  upsertImportSource,
} from "@/lib/actions/admin/import";
import { requireAdmin } from "@/lib/auth/require-admin";
import { Link } from "@/i18n/navigation";
import { formatDate, groupNumber, tashkentClock } from "@/lib/format";
import { UZ_REGIONS } from "@/lib/uz-regions";

export const metadata: Metadata = { title: adminStrings.nav.import };

// Session-gated admin page — render per request (see categories/page.tsx).
export const dynamic = "force-dynamic";

const s = adminStrings.import;

const inputClass =
  "border-border bg-background text-foreground placeholder:text-muted-foreground h-9 rounded-lg border px-2.5 text-xs focus-visible:outline-none";

const KIND_LABEL = {
  telegram: s.kindTelegram,
  rss: s.kindRss,
  web: s.kindWeb,
} as const;

function salary(job: AdminImportedJobRow): string {
  const { salaryMin: min, salaryMax: max } = job;
  if (min == null && max == null) return s.noSalary;
  const cur = job.currency === "USD" ? "$" : "soʻm";
  const range =
    min != null && max != null
      ? `${groupNumber(min)} – ${groupNumber(max)}`
      : min != null
        ? `${groupNumber(min)}+`
        : groupNumber(max!);
  return job.currency === "USD" ? `${cur}${range}` : `${range} ${cur}`;
}

/** A count from the URL: digits only, so nothing else is ever rendered. */
function count(value: string | string[] | undefined): number {
  const n = Number(pickParam(value));
  return Number.isInteger(n) && n >= 0 && n < 100_000 ? n : 0;
}

function sourceLink(kind: string, handle: string): string {
  return kind === "telegram" ? `https://t.me/${handle}` : handle;
}

export default async function AdminImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const sp = await searchParams;

  const [sources, categories, queue, stats, failures, integrations, refusal] =
    await Promise.all([
      getAdminImportSources(),
      getAdminCategories(),
      getAdminImportQueue(),
      getAdminImportStats(),
      getAdminImportFailures(),
      getAdminIntegrations(),
      getAdminImportRefusal(),
    ]);
  if (sources === null || categories === null || queue === null) {
    return <ReadKeyMissing />;
  }

  const notice = pickParam(sp.notice);
  const ordered = orderImportSources(sources);
  const failing = sources.filter((src) => src.lastError).length;

  // Posts are collected but not read without the Claude key. Said only when
  // the functions themselves report no key (saved here or on the server).
  const claude = integrations?.find((i) => i.name === "anthropic_api_key");
  const claudeKeyMissing =
    claude !== undefined && !claude.isSet && claude.source === null;

  const statItems = stats
    ? [
        { label: s.statNew, value: stats.new },
        { label: s.statImported, value: stats.imported },
        { label: s.statNotVacancy, value: stats.not_vacancy },
        { label: s.statDuplicate, value: stats.duplicate },
        { label: s.statFailed, value: stats.failed },
        { label: s.statStale, value: stats.stale },
      ]
    : [];

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
          {adminStrings.nav.import}
        </h1>
      </div>
      <div className="text-muted-foreground mb-5 max-w-3xl space-y-2 text-xs">
        <p>{s.hint}</p>
        <p>{s.legal}</p>
      </div>
      {claudeKeyMissing ? (
        <div className="border-destructive/40 bg-destructive/5 mb-5 max-w-3xl rounded-xl border p-4 text-sm">
          <p className="text-foreground">{s.keyMissing}</p>
          <Link
            href="/admin/integrations"
            className="text-foreground mt-2 inline-block font-semibold underline underline-offset-4"
          >
            {s.keyMissingLink}
          </Link>
        </div>
      ) : refusal ? (
        <div className="border-destructive/40 bg-destructive/5 mb-5 max-w-3xl rounded-xl border p-4 text-sm">
          <p className="text-foreground">{s.refused[refusal]}</p>
        </div>
      ) : null}
      <div className="mb-5">
        {notice === "err" ? (
          <ActionNote error={adminStrings.actionFailed} />
        ) : null}
        {notice === "bulk" ? (
          <ActionNote
            ok={s.bulkResult(
              count(sp.added),
              count(sp.existing),
              count(sp.failed),
            )}
          />
        ) : null}
      </div>

      {statItems.length ? (
        <section className="mb-6" aria-label={s.stats}>
          <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
            {s.stats}
          </p>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {statItems.map((it) => (
              <div
                key={it.label}
                className="border-border bg-card rounded-xl border px-4 py-3"
              >
                <dt className="text-muted-foreground text-xs">{it.label}</dt>
                <dd className="text-foreground mt-1 text-2xl font-light tabular-nums">
                  {groupNumber(it.value)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {/* Many sources at once */}
      <div className="border-border bg-card mb-4 rounded-xl border p-4">
        <p className="text-foreground mb-1 text-sm font-semibold">
          {s.bulkTitle}
        </p>
        <p className="text-muted-foreground mb-3 max-w-3xl text-xs">
          {s.bulkHint}
        </p>
        <form
          action={addImportSources}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <input type="hidden" name="locale" value={locale} />
          <textarea
            name="lines"
            required
            rows={6}
            maxLength={100000}
            placeholder={s.bulkPlaceholder}
            aria-label={s.bulkTitle}
            className="border-border bg-background text-foreground placeholder:text-muted-foreground rounded-lg border px-2.5 py-2 font-mono text-xs focus-visible:outline-none sm:col-span-2 lg:col-span-4"
          />
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.region}</span>
            <select name="region" defaultValue="" className={inputClass}>
              <option value="">{s.none}</option>
              {UZ_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.category}</span>
            <select name="categoryId" defaultValue="" className={inputClass}>
              <option value="">{s.none}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.interval}</span>
            <input
              name="interval"
              type="number"
              min={5}
              max={1440}
              defaultValue={30}
              className={inputClass}
            />
          </label>
          <label className="flex items-center gap-2 text-xs sm:h-9">
            <input
              type="checkbox"
              name="autoPublish"
              value="1"
              defaultChecked
            />
            <span className="text-foreground">{s.autoPublish}</span>
          </label>
          <p className="text-muted-foreground text-xs sm:col-span-2 lg:col-span-3">
            {s.autoPublishHint}
          </p>
          <button
            type="submit"
            className="bg-primary text-primary-foreground h-9 rounded-full px-4 text-xs font-semibold hover:opacity-90"
          >
            {s.bulkAdd}
          </button>
        </form>
      </div>

      {/* One source, every setting */}
      <details className="border-border bg-card mb-6 rounded-xl border p-4">
        <summary className="text-foreground cursor-pointer text-sm font-semibold">
          {s.newTitle}
        </summary>
        <form
          action={upsertImportSource}
          className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <input type="hidden" name="locale" value={locale} />
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.kind}</span>
            <select name="kind" defaultValue="telegram" className={inputClass}>
              <option value="telegram">{s.kindTelegram}</option>
              <option value="rss">{s.kindRss}</option>
              <option value="web">{s.kindWeb}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs lg:col-span-2">
            <span className="text-muted-foreground">{s.handle}</span>
            <input
              name="handle"
              required
              maxLength={500}
              placeholder="@kanal_nomi"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.title}</span>
            <input name="title" maxLength={120} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.region}</span>
            <select name="region" defaultValue="" className={inputClass}>
              <option value="">{s.none}</option>
              {UZ_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.category}</span>
            <select name="categoryId" defaultValue="" className={inputClass}>
              <option value="">{s.none}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{s.interval}</span>
            <input
              name="interval"
              type="number"
              min={5}
              max={1440}
              defaultValue={30}
              className={inputClass}
            />
          </label>
          <label className="flex items-center gap-2 text-xs sm:h-9">
            <input
              type="checkbox"
              name="autoPublish"
              value="1"
              defaultChecked
            />
            <span className="text-foreground">{s.autoPublish}</span>
          </label>
          <button
            type="submit"
            className="border-border bg-background text-foreground hover:bg-muted h-9 rounded-full border px-4 text-xs font-semibold lg:col-start-4"
          >
            {s.add}
          </button>
        </form>
      </details>

      {/* Sources */}
      <h2 className="text-foreground mb-3 text-lg font-light">
        {s.sources} ({sources.length})
      </h2>
      {failing > 0 ? (
        <p className="text-destructive mb-3 text-sm">
          {s.sourcesFailing(failing)}
        </p>
      ) : null}
      <div className="border-border mb-8 overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-border bg-muted/50 border-b text-left">
              {[s.handle, s.kind, s.lastRun, "Amallar"].map((h) => (
                <th
                  key={h}
                  className="text-muted-foreground px-4 py-3 text-xs font-semibold tracking-wide uppercase"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sources.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8">
                  <EmptyState title={adminStrings.empty} />
                </td>
              </tr>
            ) : (
              ordered.map((src) => (
                <tr
                  key={src.id}
                  className="border-border border-b align-top last:border-b-0"
                >
                  <td className="px-4 py-3">
                    <a
                      href={sourceLink(src.kind, src.handle)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-foreground font-medium break-all underline-offset-2 hover:underline"
                    >
                      {src.kind === "telegram" ? `@${src.handle}` : src.handle}
                    </a>
                    {src.title ? (
                      <p className="text-muted-foreground text-xs">
                        {src.title}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground text-xs">
                      {[src.defaultRegion, src.categoryName]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <span className="text-xs">{KIND_LABEL[src.kind]}</span>
                      <StatusBadge tone={src.isActive ? "ok" : "muted"}>
                        {src.isActive ? s.on : s.off}
                      </StatusBadge>
                      {src.autoPublish ? null : (
                        <StatusBadge tone="warn">{s.review}</StatusBadge>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {src.lastRunAt ? (
                      <>
                        <p>
                          {formatDate(src.lastRunAt)}{" "}
                          {tashkentClock(src.lastRunAt)}
                        </p>
                        <p className="text-muted-foreground">
                          {src.lastFound} {s.found} · {src.intervalMinutes} min
                        </p>
                      </>
                    ) : (
                      <p className="text-muted-foreground">{s.never}</p>
                    )}
                    {src.lastError ? (
                      <p className="text-destructive mt-1 max-w-xs break-words">
                        {s.error}: {src.lastError}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-2">
                      <ModerationForm
                        action={setImportSourceActive}
                        fields={{
                          locale,
                          id: src.id,
                          active: src.isActive ? "0" : "1",
                        }}
                        label={src.isActive ? s.deactivate : s.activate}
                      />
                      <ModerationForm
                        action={setImportSourceAutoPublish}
                        fields={{
                          locale,
                          id: src.id,
                          auto: src.autoPublish ? "0" : "1",
                        }}
                        label={src.autoPublish ? s.autoOff : s.autoOn}
                      />
                      <ModerationForm
                        action={deleteImportSource}
                        fields={{ locale, id: src.id }}
                        label={s.remove}
                      />
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Review queue */}
      <h2 className="text-foreground mb-1 text-lg font-light">
        {s.queue} ({queue.length})
      </h2>
      <p className="text-muted-foreground mb-3 max-w-2xl text-xs">
        {s.queueHint}
      </p>
      {queue.length === 0 ? (
        <div className="border-border mb-8 rounded-xl border px-4 py-8">
          <EmptyState title={adminStrings.empty} />
        </div>
      ) : (
        <ul className="mb-8 space-y-3">
          {queue.map((job) => (
            <li
              key={job.id}
              className="border-border bg-card rounded-xl border p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-foreground font-semibold">{job.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {[job.companyName, job.place, salary(job)]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-foreground/80 mt-2 line-clamp-4 text-xs whitespace-pre-line">
                    {job.description}
                  </p>
                  <a
                    href={job.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground mt-2 inline-block text-xs break-all underline underline-offset-2"
                  >
                    {s.openSource}: {job.sourceName ?? job.sourceUrl}
                  </a>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <ModerationForm
                    action={publishImportedJob}
                    fields={{ locale, id: job.id }}
                    label={s.publish}
                  />
                  <ModerationForm
                    action={rejectImportedJob}
                    fields={{ locale, id: job.id }}
                    label={s.reject}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {failures.length ? (
        <>
          <h2 className="text-foreground mb-3 text-lg font-light">
            {s.failedTitle}
          </h2>
          <ul className="space-y-2">
            {failures.map((f) => (
              <li
                key={f.id}
                className="border-border rounded-xl border px-4 py-3 text-xs"
              >
                <p className="text-destructive break-words">{f.reason}</p>
                <p className="text-muted-foreground mt-1 line-clamp-2">
                  {f.text}
                </p>
                {f.url ? (
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground break-all underline"
                  >
                    {f.source || f.url}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
