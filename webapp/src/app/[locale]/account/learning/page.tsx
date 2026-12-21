import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import { hiringCopy } from "@/components/hiring/copy";
import { Lessons } from "@/components/hiring/lessons";

export default async function Learning({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!(await getCurrentUser()))
    redirect(`/${locale}/sign-in?next=/${locale}/account/learning`);
  const db = await createClient();
  const { data, error } = await db
    .from("course_completions")
    .select("course,id,completed_at");
  if (error) throw new Error("Course data unavailable");
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-12">
      <h1 className="text-3xl font-semibold">{hiringCopy(locale)("learn")}</h1>
      <Lessons completed={data ?? []} />
    </main>
  );
}
