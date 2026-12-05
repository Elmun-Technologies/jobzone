"use client";

import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";

import { toast } from "@/components/ui/toast";
import { useRouter } from "@/i18n/navigation";
import { deleteSavedSearch } from "@/lib/actions/saved-search";

export function DeleteSavedSearchButton({ id }: { id: string }) {
  const t = useTranslations("savedSearches");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();

  function onDelete() {
    start(async () => {
      try {
        const res = await deleteSavedSearch(id, locale);
        if (res.signedOut) {
          window.location.href = `/${locale}/sign-in?next=/${locale}/account/saved-searches`;
          return;
        }
        if (!res.ok) {
          toast({ title: tc("error"), variant: "error" });
          return;
        }
        router.refresh();
      } catch {
        toast({ title: tc("error"), variant: "error" });
      }
    });
  }

  return (
    <button
      type="button"
      aria-label={t("delete")}
      disabled={pending}
      onClick={onDelete}
      className="text-muted-foreground hover:text-destructive shrink-0 rounded-lg p-2 transition-colors disabled:opacity-50"
    >
      <Trash2 className="size-4" />
    </button>
  );
}
