import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { PrivacyOption } from "./profile-privacy";

async function preferences(id: string) {
  try {
    const db = await createClient();
    const { data } = await db
      .from("profiles")
      .select("role,is_open_to_work,share_commute_area")
      .eq("id", id)
      .single();
    return data;
  } catch {
    return null;
  }
}

export async function VisibilitySettings({ account }: { account: string }) {
  const [t, profile] = await Promise.all([
    getTranslations("settings.privacy"),
    preferences(account),
  ]);
  return (
    <section
      className="border-border mt-8 rounded-2xl border p-5"
      id="visibility"
    >
      <h2 className="mb-3 text-lg font-semibold">{t("title")}</h2>
      {profile?.role === "job_seeker" && (
        <>
          <PrivacyOption
            key={account + "-offers-" + profile.is_open_to_work}
            account={account}
            option="offers"
            value={profile.is_open_to_work === true}
          />
          <PrivacyOption
            key={account + "-area-" + profile.share_commute_area}
            account={account}
            option="area"
            value={profile.share_commute_area === true}
          />
        </>
      )}
      {!profile && (
        <p role="status" className="text-muted-foreground mb-3 text-sm">
          {t("unavailable")}
        </p>
      )}
      <Link
        href="/privacy#rights"
        className="text-primary-ink text-sm underline underline-offset-4"
      >
        {t("rights")}
      </Link>
    </section>
  );
}
