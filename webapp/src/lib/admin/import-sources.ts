/**
 * Reads a pasted list of import sources (admin "Eʼlon importi", 0110): one
 * channel or link per line, in whatever form it was copied —
 * `@kanal`, `t.me/kanal`, `https://t.me/s/kanal`, a bare `kanal`, an RSS
 * feed or a page with a list of vacancies. The database normalises and
 * validates each one again (`admin_upsert_import_source`); this only decides
 * what a line is and drops what can never be a source.
 */

export type ImportSourceKind = "telegram" | "rss" | "web";

export interface ParsedImportSource {
  kind: ImportSourceKind;
  handle: string;
}

export interface ParsedImportSources {
  sources: ParsedImportSource[];
  /** Lines that are not a source: an invite link, plain http, a sentence. */
  invalid: string[];
}

const TG_NAME = /^[A-Za-z][A-Za-z0-9_]{3,63}$/;
const TG_LINK = /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/(.*)$/i;
// A feed by its address: /rss, /feed, /atom, *.xml, *.rss, ?format=rss.
const FEED =
  /(?:\/(?:rss|feed|atom)(?:\.xml)?\/?$|\.(?:xml|rss|atom)$|[?&](?:format|feed|type)=(?:rss|atom))/i;

function parseLine(line: string): ParsedImportSource | null {
  // A line pasted from a sheet can carry a name or a note after the link.
  const tokens = line.split(/[\s,;]+/).filter(Boolean);
  const token = tokens[0] ?? "";
  if (!token) return null;

  const tg = TG_LINK.exec(token);
  if (tg) {
    const path = tg[1].replace(/^s\//i, "");
    // t.me/+abc and t.me/joinchat/abc are invites to private chats: they
    // have no public page to read.
    if (/^(\+|joinchat\/)/i.test(path)) return null;
    const name = path.split(/[/?#]/)[0];
    return TG_NAME.test(name)
      ? { kind: "telegram", handle: name.toLowerCase() }
      : null;
  }
  if (token.startsWith("@")) {
    const name = token.slice(1);
    return TG_NAME.test(name)
      ? { kind: "telegram", handle: name.toLowerCase() }
      : null;
  }
  if (/^https:\/\//i.test(token)) {
    if (token.length > 500) return null;
    try {
      const url = new URL(token);
      if (!url.hostname.includes(".")) return null;
      return {
        kind: FEED.test(url.pathname + url.search) ? "rss" : "web",
        handle: url.toString(),
      };
    } catch {
      return null;
    }
  }
  if (/^[a-z]+:\/\//i.test(token)) return null; // http:// and the rest
  // A bare name is a channel only when it is the whole line: "Toshkentdagi
  // ishlar" is a sentence, not the channel @toshkentdagi.
  return tokens.length === 1 && TG_NAME.test(token)
    ? { kind: "telegram", handle: token.toLowerCase() }
    : null;
}

export function parseImportSourceLines(text: string): ParsedImportSources {
  const sources: ParsedImportSource[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parsed = parseLine(line);
    if (!parsed) {
      invalid.push(line.slice(0, 80));
      continue;
    }
    const key = `${parsed.kind}:${parsed.handle}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push(parsed);
  }
  return { sources, invalid };
}

/**
 * The order the admin reads a long source list in: the ones that need a look
 * first (a source whose last read failed), then the ones not read yet, then
 * the rest by name. With a few hundred sources the failing ones would
 * otherwise be lost in the middle of the table.
 */
export function orderImportSources<
  T extends {
    handle: string;
    lastError: string | null;
    lastRunAt: string | null;
  },
>(rows: readonly T[]): T[] {
  const rank = (r: T) => (r.lastError ? 0 : r.lastRunAt ? 2 : 1);
  return [...rows].sort(
    (a, b) => rank(a) - rank(b) || a.handle.localeCompare(b.handle),
  );
}
