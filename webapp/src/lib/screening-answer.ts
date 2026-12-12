/**
 * A stored screening answer as the employer reads it. The web apply form
 * saves a yes/no answer as "yes"/"no" and the mobile app as a boolean, so
 * both are shown in the reader's language (as the mobile applicant page
 * does); any other answer is shown as typed.
 */
export function screeningAnswerText(
  value: unknown,
  yes: string,
  no: string,
): string {
  if (value === true || value === "yes") return yes;
  if (value === false || value === "no") return no;
  return value == null ? "" : String(value);
}
