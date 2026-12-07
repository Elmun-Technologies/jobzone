"use client";

import { Camera, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { toast } from "@/components/ui/toast";
import { saveCompanyLogo } from "@/lib/actions/employer";
import { createClient } from "@/lib/supabase/client";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * The company logo, changed on its own (outside the company form) so a picked
 * file is stored at once and never waits on — or is lost with — the form.
 * Uploads from the browser to `company-media/<company id>/`, then a small
 * server action records the URL.
 */
export function CompanyLogoUpload({
  companyId,
  name,
  current,
}: {
  companyId: string;
  name: string;
  current: string | null;
}) {
  const t = useTranslations("employer.logo");
  const [url, setUrl] = useState(current);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const letter = name.trim().charAt(0).toUpperCase() || "?";

  async function upload(file: File) {
    if (!TYPES.includes(file.type) || file.size > MAX_BYTES) {
      toast({ title: t("invalid"), variant: "error" });
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const ext =
        file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";
      // A new name each time, so no CDN serves the previous logo.
      const path = `${companyId}/logo_${Date.now()}.${ext}`;
      const up = await supabase.storage
        .from("company-media")
        .upload(path, file, { contentType: file.type });
      if (up.error) {
        toast({ title: t("failed"), variant: "error" });
        return;
      }
      const {
        data: { publicUrl },
      } = supabase.storage.from("company-media").getPublicUrl(path);
      const res = await saveCompanyLogo(companyId, publicUrl);
      if (!res.ok) {
        toast({ title: t("failed"), variant: "error" });
        return;
      }
      setUrl(publicUrl);
      toast({ title: t("saved"), variant: "success" });
    } catch {
      toast({ title: t("failed"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-border mb-8 flex flex-wrap items-center gap-4 rounded-2xl border p-4">
      <span className="bg-primary text-primary-foreground relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl text-2xl font-semibold">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt=""
            className="size-full object-cover"
            width={64}
            height={64}
          />
        ) : (
          letter
        )}
        {busy ? (
          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
            <Loader2 className="size-5 animate-spin" />
          </span>
        ) : null}
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-foreground text-sm font-medium">{t("title")}</p>
        <p className="text-muted-foreground text-xs">{t("hint")}</p>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={TYPES.join(",")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        className="border-border text-foreground hover:border-foreground/25 ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60"
      >
        <Camera className="size-4" />
        {url ? t("change") : t("add")}
      </button>
    </div>
  );
}
