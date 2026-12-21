import { redirect } from "next/navigation";

// Keep one canonical, role-aware catalog for both pricing URLs.
export default async function PricingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ for?: string }>;
}) {
  const { locale } = await params;
  const { for: audience } = await searchParams;
  const query =
    audience === "seeker" || audience === "employer" ? `?for=${audience}` : "";
  redirect(`/${locale}/tariflar${query}`);
}
