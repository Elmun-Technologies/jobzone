import { permanentRedirect } from "next/navigation";

/**
 * Posting a vacancy is free (0100), so there is no price list to show. The old
 * /pricing URL is kept alive for links and search results that still point at
 * it and sends them to the employer page, which explains the free offer.
 */
export default async function PricingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  permanentRedirect(`/${locale}/employer`);
}
