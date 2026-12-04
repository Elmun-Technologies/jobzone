import { JsonLd } from "./json-ld";

interface JobJsonLdProps {
  title: string;
  description: string;
  datePosted: string;
  validThrough?: string;
  employmentType: string;
  hiringOrganizationName: string;
  hiringOrganizationLogo?: string;
  city: string;
  salaryMin?: number;
  salaryMax?: number;
  currency?: string;
}

function defaultValidThrough(datePosted: string): string {
  const baseMs = Date.parse(datePosted);
  const startMs = Number.isFinite(baseMs) ? baseMs : 0;
  return new Date(startMs + 30 * 24 * 60 * 60 * 1000).toISOString();
}

export function JobJsonLd({
  title,
  description,
  datePosted,
  validThrough,
  employmentType,
  hiringOrganizationName,
  hiringOrganizationLogo,
  city,
  salaryMin,
  salaryMax,
  currency = "UZS",
}: JobJsonLdProps) {
  const hasSalary =
    typeof salaryMin === "number" || typeof salaryMax === "number";
  const normalizedCurrency =
    currency.trim().toUpperCase() === "USD" ? "USD" : "UZS";

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org/",
    "@type": "JobPosting",
    title,
    description,
    datePosted,
    validThrough: validThrough || defaultValidThrough(datePosted),
    employmentType: employmentType.toUpperCase().replace(/-/g, "_"),
    hiringOrganization: {
      "@type": "Organization",
      name: hiringOrganizationName,
      ...(hiringOrganizationLogo ? { logo: hiringOrganizationLogo } : {}),
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: city,
        addressCountry: "UZ",
      },
    },
    ...(hasSalary
      ? {
          baseSalary: {
            "@type": "MonetaryAmount",
            currency: normalizedCurrency,
            value: {
              "@type": "QuantitativeValue",
              ...(typeof salaryMin === "number" ? { minValue: salaryMin } : {}),
              ...(typeof salaryMax === "number" ? { maxValue: salaryMax } : {}),
              unitText: "MONTH",
            },
          },
        }
      : {}),
  };

  return <JsonLd data={jsonLd} />;
}
