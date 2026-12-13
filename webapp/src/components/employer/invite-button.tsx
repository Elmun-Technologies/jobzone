"use client";

import { Check, Loader2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { inviteCandidate } from "@/lib/actions/invite";
import { EMPLOYER_PLANS_HREF } from "@/lib/plan-limit";
import { cn } from "@/lib/utils";

/** Invites a recommended candidate to the job; flips to a ✓ once notified. */
export function InviteButton({
  jobId,
  candidateId,
}: {
  jobId: string;
  candidateId: string;
}) {
  const t = useTranslations("employer");
  const tc = useTranslations("common");
  const [pending, start] = useTransition();
  const [invited, setInvited] = useState(false);

  if (invited) {
    return (
      <span
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "cursor-default gap-1.5",
        )}
      >
        <Check className="text-primary-ink size-4" /> {t("invited")}
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await inviteCandidate(jobId, candidateId);
          if (res.ok) {
            setInvited(true);
          } else if (res.limit !== undefined) {
            toast({
              title: t("inviteLimitTitle", { count: res.limit }),
              description: t("inviteLimitBody"),
              href: EMPLOYER_PLANS_HREF,
              actionLabel: t("planCta"),
              duration: 10000,
            });
          } else {
            toast({ title: tc("error"), variant: "error" });
          }
        })
      }
      className={cn(buttonVariants({ variant: "ink", size: "sm" }), "gap-1.5")}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <UserPlus className="size-4" />
      )}
      {t("invite")}
    </button>
  );
}
