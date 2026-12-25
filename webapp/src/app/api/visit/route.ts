import type { NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/user";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  classifySource,
  cleanTag,
  deviceOf,
  EVENT_KINDS,
  type EventKind,
  isRobot,
  isUuid,
  LANDING_LABEL,
} from "@/lib/visits/source";

export const dynamic = "force-dynamic";

const ACCOUNT_EVENTS = new Set<EventKind>([
  "signup",
  "resume_saved",
  "application",
  "bookmark",
  "vacancy_posted",
]);

const done = () => new Response(null, { status: 204 });

// Per server process: enough to keep one address from filling the table. The
// address is never stored.
const LIMIT = 90;
const WINDOW_MS = 60_000;
const hits = new Map<string, { n: number; until: number }>();

function overLimit(address: string): boolean {
  const now = Date.now();
  if (hits.size > 5000)
    for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  const seen = hits.get(address);
  if (!seen || seen.until < now) {
    hits.set(address, { n: 1, until: now + WINDOW_MS });
    return false;
  }
  return ++seen.n > LIMIT;
}

/** A page of another site must not write visits here. */
function sameSite(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  try {
    return (
      !!origin &&
      new URL(origin).host ===
        (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))
    );
  } catch {
    return false;
  }
}

/**
 * The visit counter's only door (lib/visits/client.ts). It always answers 204:
 * counting must never matter to the visitor, and a caller learns nothing.
 */
export async function POST(request: NextRequest) {
  const agent = request.headers.get("user-agent");
  if (isRobot(agent) || !sameSite(request)) return done();
  const address =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "?";
  if (overLimit(address)) return done();

  try {
    const raw = await request.text();
    if (raw.length > 2000) return done();
    const body = JSON.parse(raw) as Record<string, unknown>;
    if (!isUuid(body.v)) return done();
    const db = createAdminClient();
    if (!db) return done();

    if (body.visit && typeof body.visit === "object") {
      const v = body.visit as Record<string, unknown>;
      const host =
        typeof v.host === "string" && /^[a-z0-9.-]{3,120}$/.test(v.host)
          ? v.host
          : null;
      const medium = cleanTag(v.medium);
      const campaign = cleanTag(v.campaign, 80);
      const { source, group } = classifySource({
        referrerHost: host,
        utmSource: cleanTag(v.source),
        utmCampaign: campaign,
        userAgent: agent,
      });
      const { error } = await db.rpc("log_site_visit", {
        p_id: body.v,
        p_source: source,
        p_group: group,
        p_host: host,
        p_medium: medium,
        p_campaign: campaign,
        p_landing:
          typeof v.page === "string" && Object.hasOwn(LANDING_LABEL, v.page)
            ? v.page
            : "other",
        p_job: isUuid(v.job) ? v.job : null,
        p_device: deviceOf(agent ?? ""),
        p_locale: v.locale === "ru" || v.locale === "en" ? v.locale : "uz",
      });
      if (error) console.error("log_site_visit failed", error.message);
      return done();
    }

    const kind = EVENT_KINDS.find((k) => k === body.k);
    if (!kind) return done();
    const { error } = await db.rpc("log_site_event", {
      p_visit: body.v,
      p_kind: kind,
      p_job: isUuid(body.j) ? body.j : null,
    });
    if (error) console.error("log_site_event failed", error.message);

    // Only a signed-in person does these. The database keeps the source of a
    // fresh account (the first one, never the visit itself), so the money
    // report can say where paying customers come from.
    if (ACCOUNT_EVENTS.has(kind)) {
      const user = await getCurrentUser();
      if (user)
        await db.rpc("log_account_source", {
          p_visit: body.v,
          p_profile: user.id,
        });
    }
  } catch {
    // A malformed body or an unreachable database: nothing to count.
  }
  return done();
}
