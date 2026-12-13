import type { Metadata } from "next";

import { DataTable, type Column } from "@/components/admin/data-table";
import { ReadKeyMissing } from "@/components/admin/read-key-missing";
import { StatusBadge } from "@/components/admin/status-badge";
import { VerificationActions } from "@/components/admin/verification-actions";
import {
  getVerificationQueue,
  type VerificationRequestRow,
} from "@/lib/admin/data/verification";
import { adminStrings } from "@/lib/admin/strings";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate } from "@/lib/format";
import { Link } from "@/i18n/navigation";

export const metadata: Metadata = { title: adminStrings.nav.verification };

// Session-gated admin page — render per request.
export const dynamic = "force-dynamic";

/**
 * Worker verification queue (0119). A seeker asks from their account; the
 * team checks the documents (phone call, ID photo in chat) and decides here.
 * Requests made on a plan with `fast_verification` come first.
 */
export default async function AdminVerificationPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);

  const rows = await getVerificationQueue();
  if (!rows) return <ReadKeyMissing />;

  const columns: Column<VerificationRequestRow>[] = [
    {
      key: "person",
      header: "Ishchi",
      render: (r) => (
        <div>
          <Link
            href={`/admin/users?q=${encodeURIComponent(r.phone ?? r.fullName)}`}
            className="text-foreground font-medium hover:underline"
          >
            {r.fullName}
          </Link>
          {r.headline ? (
            <div className="text-muted-foreground text-xs">{r.headline}</div>
          ) : null}
        </div>
      ),
    },
    { key: "phone", header: "Telefon", render: (r) => r.phone ?? "—" },
    { key: "city", header: "Shahar", render: (r) => r.city ?? "—" },
    {
      key: "priority",
      header: "Navbat",
      render: (r) =>
        r.priority ? (
          <StatusBadge tone="ok">Navbatsiz (Pro)</StatusBadge>
        ) : (
          <StatusBadge tone="muted">Oddiy</StatusBadge>
        ),
    },
    {
      key: "created",
      header: "Soʻralgan",
      className: "whitespace-nowrap",
      render: (r) => formatDate(r.createdAt),
    },
    {
      key: "actions",
      header: "Qaror",
      render: (r) => <VerificationActions profileId={r.profileId} />,
    },
  ];

  return (
    <div>
      <h1 className="text-foreground mb-2 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {adminStrings.nav.verification}
      </h1>
      <p className="text-muted-foreground mb-5 max-w-2xl text-sm">
        Ishchi «Tekshirilgan» belgisini soʻradi. Telefon qiling, hujjatini
        (pasport yoki ID karta) chatda koʻring, keyin qaror qiling. Tasdiqlash
        belgini qoʻyadi va jurnalga yoziladi.
      </p>
      <DataTable columns={columns} rows={rows} rowKey={(r) => r.profileId} />
    </div>
  );
}
