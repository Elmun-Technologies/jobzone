import { setRequestLocale } from "next-intl/server";

import { ResumeStudio } from "@/components/resume/resume-studio";
import { Container } from "@/components/ui/container";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyResume } from "@/lib/data/resume";
import { resumeStart } from "@/lib/resume-agent";

export const dynamic = "force-dynamic";

export default async function NewResumePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [initial, user] = await Promise.all([getMyResume(), getCurrentUser()]);
  const sp = await searchParams;
  // Quick-apply sends a seeker with no résumé here before it can apply for
  // them, carrying the job's apply page as `next` — read but never wired
  // through, so finishing the résumé always dropped the seeker on a generic
  // recommendations list instead of back on the job they tapped Apply on.
  // Validated with safeNext() client-side, right before it's used.
  const next = typeof sp.next === "string" ? sp.next : undefined;

  return (
    <Container className="py-10">
      <ResumeStudio
        initial={initial}
        next={next}
        start={resumeStart(sp.start)}
        signedIn={Boolean(user)}
      />
    </Container>
  );
}
