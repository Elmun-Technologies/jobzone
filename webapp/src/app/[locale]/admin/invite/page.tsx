import type { Metadata } from "next";

import { VacancyInviteTool } from "@/components/admin/vacancy-invite-tool";
import { adminStrings } from "@/lib/admin/strings";
import { requireAdmin } from "@/lib/auth/require-admin";
import { getCategories } from "@/lib/data/categories";
import { siteUrl } from "@/lib/seo";

export const metadata: Metadata = { title: adminStrings.nav.invite };

// Session-gated admin page — render per request (see categories/page.tsx).
export const dynamic = "force-dynamic";

/**
 * Vacancy invite links: the team fills in a vacancy for an employer it
 * talked to and sends a link that opens the post form pre-filled. See
 * src/lib/job-invite.ts. Everything here happens in the browser; nothing
 * is written until the employer publishes.
 */
export default async function AdminInvitePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const categories = await getCategories();

  return (
    <div>
      <h1 className="text-foreground mb-5 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {adminStrings.nav.invite}
      </h1>
      <p className="text-muted-foreground mb-5 max-w-2xl text-xs">
        {adminStrings.invite.hint}
      </p>
      <VacancyInviteTool
        origin={siteUrl()}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      />
    </div>
  );
}
