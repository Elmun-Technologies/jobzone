/**
 * The job-post markdown subset that `RichText` (components/jobs/rich-text.tsx)
 * renders on the page, written out as an HTML string — for the JobPosting
 * JSON-LD `description`, which Google reads as HTML. Same rules as the page:
 * blank-line paragraphs (single newlines → <br>), `#`–`###` headings, `-` `*`
 * `•` bullets, `1.` numbered lists, `**bold**`.
 *
 * Employer text is HTML-escaped first, so "a < b" or a pasted tag is shown as
 * text, never parsed as markup.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inline(text: string): string {
  return escapeHtml(text).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
}

export function richTextToHtml(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n");
      const heading = lines.length === 1 && block.match(/^#{1,3}\s+(.*)$/);
      if (heading) return `<h3>${inline(heading[1])}</h3>`;
      if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
        const items = lines.map(
          (l) => `<li>${inline(l.replace(/^\s*[-*•]\s+/, ""))}</li>`,
        );
        return `<ul>${items.join("")}</ul>`;
      }
      if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
        const items = lines.map(
          (l) => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>`,
        );
        return `<ol>${items.join("")}</ol>`;
      }
      return `<p>${lines.map(inline).join("<br>")}</p>`;
    })
    .join("");
}
