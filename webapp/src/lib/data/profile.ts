import "server-only";

import { createClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

export interface ProfileDetails {
  fullName: string;
  headline: string;
  bio: string;
  phone: string;
  city: string;
  country: string;
  /** Public Storage URL, or "" — the résumé photo (see AvatarUpload). */
  avatarUrl: string;
}

const EMPTY: ProfileDetails = {
  fullName: "",
  headline: "",
  bio: "",
  phone: "",
  city: "",
  country: "",
  avatarUrl: "",
};

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The signed-in user's own editable profile fields. */
export async function getMyProfileDetails(): Promise<ProfileDetails | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) {
      throw new Error("Profile auth check failed", { cause: authError });
    }
    if (!user) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select("full_name, headline, bio, phone, city, country, avatar_url")
      .eq("id", user.id)
      .maybeSingle();
    if (error) {
      throw new Error("Profile query failed", { cause: error });
    }
    if (!data) return EMPTY;
    const r = data as Record<string, unknown>;
    return {
      fullName: str(r.full_name),
      headline: str(r.headline),
      bio: str(r.bio),
      phone: str(r.phone),
      city: str(r.city),
      country: str(r.country),
      avatarUrl: str(r.avatar_url),
    };
  } catch (e) {
    console.error("Failed to read user profile details:", e);
    throw new Error("Profile unavailable", { cause: e });
  }
}
