/**
 * Only echo the opaque, per-submit reference on successful redirects.
 * Form fields (in particular the job id and answers) stay out of the URL.
 */
export function confirmationSuffix(form: FormData): string {
  const id = form.get("confirmationId");
  return typeof id === "string" && /^[0-9a-f]{32}$/.test(id)
    ? `&confirmation=${id}`
    : "";
}
