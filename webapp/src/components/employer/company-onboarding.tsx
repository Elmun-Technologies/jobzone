"use client";

import { Building2, Clock3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  cancelCompanyClaim,
  lookupClaimCompanies,
  requestCompanyClaim,
} from "@/lib/actions/company-claims";
import { createCompany } from "@/lib/actions/employer";
import type { ClaimCompany, MyClaim } from "@/lib/data/company-claims";
import { cn } from "@/lib/utils";

import { CompanyForm } from "./company-form";

const fieldClass =
  "border-border bg-background text-foreground focus-visible:ring-ring mt-1 block min-h-11 w-full rounded-lg border px-3 py-2 outline-none focus-visible:ring-2";

function Identity({ company }: { company: ClaimCompany }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Building2
        aria-hidden
        className="text-muted-foreground size-5 shrink-0"
      />
      <div className="min-w-0 break-words">
        <p className="font-semibold">{company.name}</p>
        <p className="text-muted-foreground text-sm">
          {[company.headquarters, company.website].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}

function ClaimForm({
  company,
  onBack,
}: {
  company: ClaimCompany;
  onBack: () => void;
}) {
  const t = useTranslations("companyClaim");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="ph-no-capture ph-no-record ym-hide-content space-y-4"
      data-clarity-mask="true"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        start(async () => {
          const result = await requestCompanyClaim(data).catch(() => "failed");
          setError(result);
          if (
            !result ||
            result === "alreadyPending" ||
            result === "alreadyEmployer"
          )
            router.refresh();
        });
      }}
    >
      <input type="hidden" name="companyId" value={company.id} />
      <div className="bg-muted rounded-xl p-4">
        <Identity company={company} />
        <p className="text-muted-foreground mt-3 text-sm">{t("reviewHint")}</p>
      </div>
      <label className="block text-sm font-medium">
        {t("position")}
        <input
          required
          name="position"
          autoComplete="organization-title"
          minLength={2}
          maxLength={100}
          className={fieldClass}
        />
      </label>
      <label className="block text-sm font-medium">
        {t("contact")}
        <input
          required
          name="contact"
          minLength={5}
          maxLength={160}
          className={fieldClass}
        />
      </label>
      <label className="block text-sm font-medium">
        {t("evidence")}
        <textarea
          required
          name="evidence"
          rows={4}
          minLength={10}
          maxLength={1500}
          aria-describedby="proof-privacy"
          className={fieldClass}
        />
      </label>
      <p className="text-muted-foreground text-sm" id="proof-privacy">
        {t("privacy")}
      </p>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {t(error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="ink" disabled={pending} type="submit">
          {t("submit")}
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          type="button"
          onClick={onBack}
        >
          {t("back")}
        </Button>
      </div>
    </form>
  );
}

export function CompanyOnboarding({
  next,
  claim,
  initial,
  unavailable,
  loadFailed,
}: {
  next?: string;
  claim?: MyClaim;
  initial?: ClaimCompany;
  unavailable: boolean;
  loadFailed: boolean;
}) {
  const t = useTranslations("companyClaim");
  const te = useTranslations("employer");
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [selected, setSelected] = useState<ClaimCompany | null>(
    initial?.claimable && claim?.company_id !== initial.id ? initial : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [lookup, setLookup] = useState<{
    query: string;
    companies: ClaimCompany[] | null;
  } | null>(initial ? { query: initial.name, companies: [initial] } : null);
  const query = name.trim();
  const pending = claim?.status === "pending";
  const needsLookup = !!query && query !== lookup?.query;
  useEffect(() => {
    if (pending || selected || !needsLookup || loadFailed) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const companies = await lookupClaimCompanies({ name: query }).catch(
        () => null,
      );
      if (!cancelled) setLookup({ query, companies });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pending, selected, query, needsLookup, loadFailed]);

  const matches = query && !needsLookup ? lookup?.companies : [];
  const refresh = () => start(() => router.refresh());
  if (loadFailed)
    return (
      <div className="space-y-3">
        <p role="alert">{t("lookupFailed")}</p>
        <Button variant="outline" onClick={refresh} disabled={busy}>
          {t("refresh")}
        </Button>
      </div>
    );

  function cancel(id: string) {
    start(async () => {
      const result = await cancelCompanyClaim(id).catch(() => "failed");
      setError(result);
      if (!result || result === "reviewed") {
        setSelected(null);
        setLookup(null);
        router.refresh();
      }
    });
  }
  function retry(id: string) {
    start(async () => {
      const companies = await lookupClaimCompanies({ id }).catch(() => null);
      const candidate = companies?.[0];
      if (!candidate?.claimable) {
        setError(
          !companies ? "lookupFailed" : candidate ? "owned" : "unavailable",
        );
        return;
      }
      setError(null);
      setSelected(candidate);
    });
  }

  if (pending)
    return (
      <section className="border-border bg-card mt-5 space-y-3 rounded-2xl border p-5">
        <h2 role="status" className="flex items-center gap-2 font-semibold">
          <Clock3 className="size-5" aria-hidden />
          {t("pending")}
        </h2>
        <p className="break-words">{claim.company_name}</p>
        <p className="text-muted-foreground text-sm">{t("pendingHint")}</p>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {t(error)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} variant="ink" onClick={refresh}>
            {t("refresh")}
          </Button>
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => cancel(claim.id)}
          >
            {t("cancel")}
          </Button>
        </div>
      </section>
    );

  return (
    <div className="mt-4 space-y-4">
      {selected && (
        <ClaimForm
          company={selected}
          onBack={() => {
            setSelected(null);
            setLookup(null);
          }}
        />
      )}
      {/* Keep unfinished company details mounted while the applicant reads
          the review requirements or switches back from a claim. */}
      <div hidden={!!selected} className="space-y-4">
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        {claim &&
          (claim.status === "rejected" || claim.status === "superseded") && (
            <section className="border-border bg-card space-y-2 rounded-xl border p-4">
              <h2 className="font-semibold">
                {t(claim.status, { company: claim.company_name })}
              </h2>
              {claim.status === "rejected" && (
                <>
                  {claim.reason && (
                    <p
                      className="ph-no-capture ph-no-record ym-hide-content text-muted-foreground text-sm break-words whitespace-pre-wrap"
                      data-clarity-mask="true"
                    >
                      {claim.reason}
                    </p>
                  )}
                  <Button
                    variant="outline"
                    type="button"
                    disabled={busy}
                    onClick={() => retry(claim.company_id)}
                  >
                    {t("retry")}
                  </Button>
                </>
              )}
            </section>
          )}
        {(error || unavailable) && (
          <p role="alert" className="text-destructive text-sm">
            {t(error ?? "unavailable")}
          </p>
        )}
        <CompanyForm
          action={createCompany}
          submitLabel={te("createCompany")}
          next={next}
          showWebsite={false}
          blocked={
            busy ||
            !query ||
            needsLookup ||
            !matches ||
            matches.some((c) => c.exact_match)
          }
          nameField={
            <>
              <label className="block text-sm font-medium">
                {te("companyName")} *
                <input
                  required
                  name="name"
                  autoComplete="organization"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError(null);
                  }}
                  className={fieldClass}
                />
              </label>
              {needsLookup && (
                <p role="status" className="text-muted-foreground text-sm">
                  {t("looking")}
                </p>
              )}
              {matches === null && (
                <div role="alert" className="space-y-2">
                  <p className="text-destructive text-sm">
                    {t("lookupFailed")}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLookup(null)}
                  >
                    {t("refresh")}
                  </Button>
                </div>
              )}
              {matches?.map((company) => (
                <section
                  key={company.id}
                  className={cn(
                    "border-border space-y-3 rounded-xl border p-4",
                    company.exact_match && "bg-muted",
                  )}
                >
                  <Identity company={company} />
                  {company.claimable ? (
                    <>
                      <h2 className="font-semibold">{t("question")}</h2>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => setSelected(company)}
                      >
                        {t("claim")}
                      </Button>
                    </>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {t("owned")}
                    </p>
                  )}
                </section>
              ))}
            </>
          }
        />
      </div>
    </div>
  );
}
