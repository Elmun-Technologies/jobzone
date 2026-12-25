/** The dates a statistics page covers: Tashkent days, both ends included.
 * Presets travel as `?p=week`, any other range as `?from=…&to=…`. */

export const PRESETS = [
  "today",
  "yesterday",
  "week",
  "month",
  "this_month",
  "last_month",
  "quarter",
  "year",
] as const;
export type Preset = (typeof PRESETS)[number];
const DEFAULT: Preset = "month";
/** The database refuses more (_insight_check). */
const MAX_DAYS = 800;

export const presetLabel: Record<Preset, string> = {
  today: "Bugun",
  yesterday: "Kecha",
  week: "7 kun",
  month: "30 kun",
  this_month: "Shu oy",
  last_month: "Oʻtgan oy",
  quarter: "90 kun",
  year: "1 yil",
};

export interface Period {
  from: string;
  to: string;
  days: number;
  preset: Preset | null;
  /** What to carry in links, empty for the default period. */
  query: Record<string, string>;
}

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Today in Tashkent (UTC+5, no summer time). */
export const tashkentToday = (now = Date.now()) => iso(now + 5 * 3_600_000);

export const addDays = (day: string, n: number) => iso(ms(day) + n * DAY);

/** "2026-12-25" when it is a real date, else null. */
export function readDay(raw: string | undefined): string | null {
  if (!raw || !/^20\d\d-\d\d-\d\d$/.test(raw)) return null;
  const at = ms(raw);
  return Number.isNaN(at) || iso(at) !== raw ? null : raw;
}

function presetRange(preset: Preset, today: string): [string, string] {
  const first = `${today.slice(0, 8)}01`;
  switch (preset) {
    case "today":
      return [today, today];
    case "yesterday":
      return [addDays(today, -1), addDays(today, -1)];
    case "week":
      return [addDays(today, -6), today];
    case "month":
      return [addDays(today, -29), today];
    case "this_month":
      return [first, today];
    case "last_month": {
      const last = addDays(first, -1);
      return [`${last.slice(0, 8)}01`, last];
    }
    case "quarter":
      return [addDays(today, -89), today];
    case "year":
      return [addDays(today, -364), today];
  }
}

export function periodOf(
  sp: Record<string, string | string[] | undefined>,
  now = Date.now(),
): Period {
  const one = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const today = tashkentToday(now);
  const make = (from: string, to: string, preset: Preset | null): Period => ({
    from,
    to,
    preset,
    days: Math.round((ms(to) - ms(from)) / DAY) + 1,
    query:
      preset === DEFAULT
        ? {}
        : preset
          ? { p: preset }
          : ({ from, to } as const),
  });

  const a = readDay(one("from"));
  const b = readDay(one("to"));
  if (a || b) {
    let [from, to] = [a ?? b!, b ?? today];
    if (from > to) [from, to] = [to, from];
    if (to > today) to = today;
    if (from > to) from = to;
    if (addDays(from, MAX_DAYS) < to) from = addDays(to, -MAX_DAYS);
    return make(from, to, null);
  }
  const preset = PRESETS.find((p) => p === one("p")) ?? DEFAULT;
  return make(...presetRange(preset, today), preset);
}

const dots = (day: string) => day.split("-").reverse().join(".");
/** "25.12.2026" or "01.12.2026 – 25.12.2026". */
export const periodText = (p: Pick<Period, "from" | "to">) =>
  p.from === p.to ? dots(p.from) : `${dots(p.from)} – ${dots(p.to)}`;

const MONTHS =
  "Yanvar,Fevral,Mart,Aprel,May,Iyun,Iyul,Avgust,Sentabr,Oktabr,Noyabr,Dekabr".split(
    ",",
  );
/** The month of the calendar page: "2026-12", never one still to come. */
export function monthOf(raw: string | undefined, now = Date.now()) {
  const current = tashkentToday(now).slice(0, 7);
  const month =
    raw && /^20\d\d-(0[1-9]|1[0-2])$/.test(raw) && raw <= current
      ? raw
      : current;
  const first = `${month}-01`;
  const next = addDays(first, 32).slice(0, 7);
  return {
    month,
    first,
    title: `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`,
    prev: addDays(first, -1).slice(0, 7),
    next: next <= current ? next : null,
    days: Math.round((ms(`${next}-01`) - ms(first)) / DAY),
    /** Empty cells before the first day; the week starts on Monday. */
    lead: (new Date(ms(first)).getUTCDay() + 6) % 7,
  };
}
