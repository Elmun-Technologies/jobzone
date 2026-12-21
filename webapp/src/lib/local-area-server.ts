import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { areaFromName, type LocalArea } from "./local-area";
import { AREA_COOKIE, parseSelection } from "./local-area-cookie";
import { hasSupabase } from "./data/supabase-env";
import { createClient } from "./supabase/server";

/** Request-scoped. Never put this in a shared landing-page cache. */
export const readLocalArea = cache(async (): Promise<LocalArea | null> => {
  const jar = await cookies();
  const selected = parseSelection(jar.get(AREA_COOKIE)?.value);
  if (selected.mode !== "auto" || selected.area) return selected.area;
  if (
    !hasSupabase() ||
    !jar.getAll().some((c) => /^sb-.*-auth-token/.test(c.name))
  )
    return null;
  try {
    const db = await createClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return null;
    const { data } = await db
      .from("profiles")
      .select("city")
      .eq("id", user.id)
      .maybeSingle();
    return areaFromName(data?.city);
  } catch {
    return null;
  }
});
