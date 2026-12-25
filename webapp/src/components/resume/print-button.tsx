"use client";

import { Download } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";

/** The browser's own print window saves the sheet as a PDF. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={buttonVariants({ variant: "primary", size: "sm" })}
    >
      <Download className="size-4" />
      {label}
    </button>
  );
}
