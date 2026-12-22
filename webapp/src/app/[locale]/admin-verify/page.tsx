import { notFound, redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { AdminFactor } from "@/components/auth/admin-factor";
import { getCurrentUser } from "@/lib/auth/user";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (user?.app_metadata?.role === "admin") redirect("/" + locale + "/admin");
  if (user?.app_metadata?.role !== "admin_pending") notFound();
  const factors =
    user.factors?.filter(
      (f) => f.status === "verified" && f.factor_type === "totp",
    ) ?? [];
  return (
    <AuthShell>
      <AdminFactor id={factors[0]?.id} />
    </AuthShell>
  );
}
