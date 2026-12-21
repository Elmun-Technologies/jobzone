"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState, type ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { CompanyFormState } from "@/lib/actions/employer";
import { cn } from "@/lib/utils";

const inputClass =
  "h-11 w-full rounded-lg border border-border bg-background px-3 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

export interface CompanyInitial {
  id?: string;
  name?: string;
  about?: string | null;
  industry?: string | null;
  website?: string | null;
  headquarters?: string | null;
}

/** Shared create/edit company form. `action` is the matching Server Action. */
export function CompanyForm({
  action,
  initial,
  submitLabel,
  next,
  showWebsite = true,
  nameField,
  blocked = false,
}: {
  action: (
    prev: CompanyFormState,
    formData: FormData,
  ) => Promise<CompanyFormState>;
  initial?: CompanyInitial;
  submitLabel: string;
  /** Where to land after creating the company (e.g. back on a post-vacancy
   * draft that was waiting on a company to exist). */
  next?: string;
  /** The optional website field adds friction to the guest post-a-job detour,
   * so it's hidden on onboarding and shown only on the full edit form. */
  showWebsite?: boolean;
  /** Onboarding adds the name lookup here without nesting the claim form. */
  nameField?: ReactNode;
  blocked?: boolean;
}) {
  const t = useTranslations("employer");
  const locale = useLocale();
  const tc = useTranslations("companyClaim");
  // React resets uncontrolled form fields on a resolved action, including
  // a duplicate or a stale claim. Keep the employer's work on those paths.
  const [fields, setFields] = useState(initial ?? {});
  function field(name: keyof CompanyInitial) {
    return {
      value: fields[name] ?? "",
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        const value = event.target.value;
        setFields((current) => ({ ...current, [name]: value }));
      },
    };
  }
  const [state, formAction, pending] = useActionState<
    CompanyFormState,
    FormData
  >(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {initial?.id ? (
        <input type="hidden" name="companyId" value={initial.id} />
      ) : null}

      {nameField ?? (
        <label className="block">
          <span className="text-foreground mb-1 block text-sm font-medium">
            {t("companyName")} *
          </span>
          <input
            name="name"
            required
            {...field("name")}
            className={inputClass}
          />
        </label>
      )}

      <label className="block">
        <span className="text-foreground mb-1 block text-sm font-medium">
          {t("companyAbout")}
        </span>
        <textarea
          name="about"
          rows={4}
          {...field("about")}
          className={cn(inputClass, "h-auto py-2")}
        />
      </label>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-foreground mb-1 block text-sm font-medium">
            {t("industry")}
          </span>
          <input
            name="industry"
            {...field("industry")}
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="text-foreground mb-1 block text-sm font-medium">
            {t("headquarters")}
          </span>
          <input
            name="headquarters"
            {...field("headquarters")}
            className={inputClass}
          />
        </label>
      </div>

      {showWebsite ? (
        <label className="block">
          <span className="text-foreground mb-1 block text-sm font-medium">
            {t("website")}
          </span>
          {/* type="text", not "url": a bare domain ("acme.uz") must not fail
              browser validation and silently block the whole form. */}
          <input
            name="website"
            type="text"
            inputMode="url"
            {...field("website")}
            placeholder="example.uz"
            className={inputClass}
          />
        </label>
      ) : null}

      {state.error ? (
        <p role="alert" className="text-destructive text-sm font-medium">
          {tc.has(state.error) ? tc(state.error) : t("errUnknown")}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending || blocked}
        className={cn(buttonVariants({ variant: "ink", size: "lg" }))}
      >
        {submitLabel}
      </button>
    </form>
  );
}
