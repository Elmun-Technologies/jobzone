// The résumé files Claude can read: PDF and photos.

const signatures: Record<string, string> = {
  "application/pdf": "%PDF-",
  "image/jpeg": "\xff\xd8\xff",
  "image/png": "\x89PNG\r\n\x1a\n",
  "image/gif": "GIF8",
  "image/webp": "RIFF",
};

/** Never forward an unrecognized upload based on the client's MIME alone. */
export function validResumeFile(data: string, mime: string): boolean {
  if (!Object.hasOwn(signatures, mime) || !data || data.length % 4 !== 0 ||
    /[^A-Za-z0-9+/=]/.test(data)) return false;
  const pad = data.indexOf("=");
  if (pad >= 0 && data.slice(pad) !== "=" && data.slice(pad) !== "==") return false;
  try {
    const header = atob(data.slice(0, 24));
    return header.startsWith(signatures[mime]) &&
      (mime !== "image/webp" || header.slice(8, 12) === "WEBP");
  } catch {
    return false;
  }
}
