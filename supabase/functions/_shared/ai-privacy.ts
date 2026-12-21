// Best-effort masking, not anonymization. Free text can still identify its author.
export function maskPrivateText(value: string): string {
  return value
    .replaceAll("\u0000", "")
    .replace(/[\u200b-\u200d\ufeff]/gu, "")
    .replace(/(?:https?:\/\/|www\.|t\.me\/)[^\s<>]+/giu, "[link]")
    .replace(/[\p{L}\d._%+-]{1,128}@[\p{L}\d.-]+\.[\p{L}]{2,}/gu, "[email]")
    .replace(/@[\p{L}\d_]{3,}/gu, "[contact]")
    .replace(/\b[A-Z]{2}\s?\d{7}\b/giu, "[id]")
    // Local phones, international numbers, PINFL and card numbers. Keep
    // amounts such as "12 000" and individual years useful to the interview.
    .replace(/\+?\d(?:[ ().-]{0,3}\d){8,}/gu, "[number]");
}

export function privateResponse(response: Response): Response {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
