// Calendar-date helpers. The API speaks plain "YYYY-MM-DD" strings; inside the app a date is a
// local-midnight Date (or its millisecond value), so nothing ever shifts across time zones.

export const DAY = 86_400_000;
export const YEAR = 365.2425 * DAY;

const pad = (n) => String(n).padStart(2, "0");

/** "2019-03-14" → local-midnight Date, or null. */
export function parseDay(value) {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const date = new Date(+m[1], +m[2] - 1, +m[3]);
  return date.getMonth() === +m[2] - 1 ? date : null;
}

/** Date or ms → "YYYY-MM-DD" in local time. */
export function toDayString(value) {
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function startOfDay(value) {
  const d = new Date(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(value, days) {
  const d = new Date(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

export const today = () => startOfDay(Date.now());

// ---------- fuzzy precision ----------

export const PRECISIONS = ["day", "month", "season", "year"];
export const SEASONS = [
  { key: "spring", label: "Spring", month: 2 },
  { key: "summer", label: "Summer", month: 5 },
  { key: "autumn", label: "Autumn", month: 8 },
  { key: "winter", label: "Winter", month: 11 },
];

/** Snaps a date to the first day of the span its precision describes. */
export function normalizeToPrecision(value, precision) {
  const d = startOfDay(value);
  const y = d.getFullYear();
  const m = d.getMonth();
  switch (precision) {
    case "month":
      return new Date(y, m, 1);
    case "season":
      // Winter starts in December and owns the following January and February.
      if (m < 2) return new Date(y - 1, 11, 1);
      return new Date(y, m - ((m - 2) % 3), 1);
    case "year":
      return new Date(y, 0, 1);
    default:
      return d;
  }
}

/** First instant after the span that starts at `start` with the given precision. */
export function spanEnd(start, precision) {
  const d = new Date(start);
  const y = d.getFullYear();
  const m = d.getMonth();
  switch (precision) {
    case "month":
      return new Date(y, m + 1, 1);
    case "season":
      return new Date(y, m + 3, 1);
    case "year":
      return new Date(y + 1, 0, 1);
    default:
      return new Date(y, m, d.getDate() + 1);
  }
}

export function seasonOf(value) {
  const start = normalizeToPrecision(value, "season");
  return { season: SEASONS.find((s) => s.month === start.getMonth()), year: start.getFullYear() };
}

// ---------- formatting ----------

const fmtDay = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const fmtDayLong = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const fmtMonth = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const fmtMonthShort = new Intl.DateTimeFormat(undefined, { month: "short" });
const fmtMonthLong = new Intl.DateTimeFormat(undefined, { month: "long" });
const fmtWeekday = new Intl.DateTimeFormat(undefined, { weekday: "short" });

export const formatDay = (value) => fmtDay.format(new Date(value));
export const formatDayLong = (value) => fmtDayLong.format(new Date(value));
export const formatMonth = (value) => fmtMonth.format(new Date(value));
export const monthShort = (value) => fmtMonthShort.format(new Date(value));
export const monthLong = (value) => fmtMonthLong.format(new Date(value));
export const weekdayShort = (value) => fmtWeekday.format(new Date(value));

/** A date as precisely as it is known: "14 Mar 2019", "March 2019", "Summer 2019" or "2019". */
export function formatFuzzy(value, precision = "day", { long = false } = {}) {
  const d = new Date(value);
  switch (precision) {
    case "month":
      return formatMonth(d);
    case "season": {
      const { season, year } = seasonOf(d);
      return season.key === "winter"
        ? `Winter ${year}/${String(year + 1).slice(2)}`
        : `${season.label} ${year}`;
    }
    case "year":
      return String(d.getFullYear());
    default:
      return long ? formatDayLong(d) : formatDay(d);
  }
}

/** Human date line for an entry, including the end of a span ("… – present" while ongoing). */
export function formatEntryDate(entry, { long = false } = {}) {
  const start = parseDay(entry.dateStart);
  if (!start) return "No date";
  const first = formatFuzzy(start, entry.datePrecision, { long });
  if (!entry.isSpan) return first;
  const end = parseDay(entry.dateEnd);
  return `${first} – ${end ? formatDay(end) : "present"}`;
}

/** "3 years, 2 months" style length of a span. */
export function formatDuration(startMs, endMs) {
  const a = new Date(startMs);
  const b = new Date(endMs);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  if (months < 1) {
    const days = Math.max(1, Math.round((endMs - startMs) / DAY));
    return `${days} day${days === 1 ? "" : "s"}`;
  }
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [];
  if (years) parts.push(`${years} year${years === 1 ? "" : "s"}`);
  if (rest) parts.push(`${rest} month${rest === 1 ? "" : "s"}`);
  return parts.join(", ");
}

/** Whole years and remaining months between a birth date and another date; null before birth. */
export function ageAt(birth, at) {
  if (!birth || !at) return null;
  const b = new Date(birth);
  const d = new Date(at);
  if (d < b) return null;
  let months = (d.getFullYear() - b.getFullYear()) * 12 + (d.getMonth() - b.getMonth());
  if (d.getDate() < b.getDate()) months -= 1;
  return { years: Math.floor(months / 12), months: months % 12 };
}

export function formatAge(age) {
  if (!age) return "";
  if (age.years < 1) return `${age.months} month${age.months === 1 ? "" : "s"} old`;
  return age.years < 4 && age.months ? `${age.years}y ${age.months}m old` : `${age.years} years old`;
}

// ---------- "jump to date" parsing ----------

// English and German month stems; a word matches the month whose stem it starts with.
const MONTH_STEMS = [
  ["jan", "jän"],
  ["feb"],
  ["mar", "mär", "maer"],
  ["apr"],
  ["may", "mai"],
  ["jun"],
  ["jul"],
  ["aug"],
  ["sep"],
  ["oct", "okt"],
  ["nov"],
  ["dec", "dez"],
];
const SEASON_WORDS = {
  spring: 2, frühling: 2, fruehling: 2, frühjahr: 2,
  summer: 5, sommer: 5,
  autumn: 8, fall: 8, herbst: 8,
  winter: 11,
};

function monthFromWord(word) {
  const index = MONTH_STEMS.findIndex((stems) => stems.some((s) => word.startsWith(s)));
  return index === -1 ? null : index;
}

const validYear = (y) => y >= 1000 && y <= 2999;

function range(start, precision, label) {
  return { start, end: spanEnd(start, precision), precision, label: label ?? formatFuzzy(start, precision) };
}

/**
 * Understands things a person types to say "take me there": "2014", "mar 2019", "2019-03",
 * "summer 2019", "14.3.2019", "2019-03-14", "today". Returns { start, end, precision, label } or null.
 */
export function parseJump(input) {
  const text = input.trim().toLowerCase();
  if (!text) return null;

  if (["today", "now", "heute"].includes(text)) return range(today(), "day", "Today");

  let m;
  if ((m = /^(\d{4})$/.exec(text)) && validYear(+m[1])) return range(new Date(+m[1], 0, 1), "year");

  // ISO day, and month
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text))) return dayRange(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{4})[-/.](\d{1,2})$/.exec(text))) return monthRange(+m[1], +m[2]);

  // day.month.year (also with / or -), then month.year
  if ((m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text))) return dayRange(+m[3], +m[2], +m[1]);
  if ((m = /^(\d{1,2})[./-](\d{4})$/.exec(text))) return monthRange(+m[2], +m[1]);

  // words: "summer 2019", "march 2019", "14 march 2019", "march 14 2019"
  const words = text.replace(/[,.]/g, " ").split(/\s+/).filter(Boolean);
  const year = words.map(Number).find((n) => Number.isInteger(n) && validYear(n));
  if (!year) return null;
  const rest = words.filter((w) => +w !== year);

  if (rest.length === 1 && SEASON_WORDS[rest[0]] !== undefined) {
    return range(new Date(year, SEASON_WORDS[rest[0]], 1), "season");
  }
  const monthWord = rest.find((w) => !/^\d/.test(w));
  const month = monthWord ? monthFromWord(monthWord) : null;
  if (month === null) return null;
  const dayWord = rest.find((w) => /^\d{1,2}(st|nd|rd|th)?$/.test(w));
  if (dayWord) return dayRange(year, month + 1, parseInt(dayWord, 10));
  return rest.length === 1 ? monthRange(year, month + 1) : null;
}

function dayRange(y, m, d) {
  const date = new Date(y, m - 1, d);
  if (!validYear(y) || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return range(date, "day");
}

function monthRange(y, m) {
  if (!validYear(y) || m < 1 || m > 12) return null;
  return range(new Date(y, m - 1, 1), "month");
}
