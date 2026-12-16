// Collection dates are entered as DD-MM-YYYY (day first, always) but
// stored as ISO (YYYY-MM-DD) in Postgres — a `date` column with a
// dash-separated non-ISO string is ambiguous (e.g. "05-09-2026" could be
// read as day=05 or month=05 depending on server settings), so the
// conversion happens explicitly here rather than trusting Postgres to
// guess. The separator between the three parts is flexible — a hyphen,
// slash, backslash, comma, or period are all accepted (and need not
// match each other within one date) — since that's just typing
// convenience; the DD-MM-YYYY part order itself never changes. The day
// and month are each one or two digits — "8/9/1996" is accepted and read
// as 08-09-1996 — so nobody has to remember to zero-pad while typing.
const SEPARATOR = String.raw`[-/\\.,]`;
const DATE_PATTERN = new RegExp(`^(\\d{1,2})${SEPARATOR}(\\d{1,2})${SEPARATOR}(\\d{4})$`);

export const DATE_FORMAT_LABEL = "DD-MM-YYYY";

// A longer hint for instructional copy (import/template dialogs) — same
// format, spelling out which separators are accepted.
export const DATE_FORMAT_HELP = "DD-MM-YYYY (separators -, /, \\, comma, or period are all fine)";

// Returns the equivalent ISO date (YYYY-MM-DD) if `value` is a valid
// DD-MM-YYYY date — with any of -, /, \, comma, or period as the
// separator, and the day/month optionally a single digit — or null if it
// isn't (wrong shape, or a date that doesn't exist, like 31-02-2026).
export function parseDDMMYYYY(value: string): string | null {
  const match = DATE_PATTERN.exec(value.trim());
  if (!match) return null;

  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);

  const date = new Date(Date.UTC(year, month - 1, day));
  const roundTrips =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  if (!roundTrips) return null;
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

export type DatePrecision = "day" | "month" | "year";

// A trailing two-part MM-YYYY, and a bare four-digit YYYY — same flexible
// separator as the full date above. Never ambiguous with it: a full date
// always has three parts, so a two- or one-part value can only be parsed
// as one of these.
const MONTH_YEAR_PATTERN = new RegExp(`^(\\d{1,2})${SEPARATOR}(\\d{4})$`);
const YEAR_PATTERN = /^(\d{4})$/;

export type ParsedPartialDate = { iso: string; precision: DatePrecision };

// A longer hint for instructional copy, for fields (like a sample's
// collection date) where the exact day — or even month — isn't always
// known.
export const PARTIAL_DATE_FORMAT_HELP =
  "DD-MM-YYYY, MM-YYYY, or just YYYY (separators -, /, \\, comma, or period are all fine)";
export const PARTIAL_DATE_FORMAT_LABEL = "DD-MM-YYYY, MM-YYYY, or YYYY";

// Like parseDDMMYYYY, but also accepts a month-year ("09-2026") or a bare
// year ("2026") for a date that isn't fully known. The missing day/month
// is filled with "01" so the database's `date` column always holds a
// complete date — how much of it is real is tracked alongside in a
// *_precision column (see formatPartialDateForEditing and
// formatDateDisplay's precision argument, which read it back), so display
// never implies a day or month that wasn't actually given.
export function parsePartialDate(value: string): ParsedPartialDate | null {
  const trimmed = value.trim();

  const full = parseDDMMYYYY(trimmed);
  if (full) return { iso: full, precision: "day" };

  const monthYear = MONTH_YEAR_PATTERN.exec(trimmed);
  if (monthYear) {
    const [, mm, yyyy] = monthYear;
    const month = Number(mm);
    if (month < 1 || month > 12) return null;
    return { iso: `${yyyy}-${mm.padStart(2, "0")}-01`, precision: "month" };
  }

  const year = YEAR_PATTERN.exec(trimmed);
  if (year) return { iso: `${year[1]}-01-01`, precision: "year" };

  return null;
}

// The inverse of parsePartialDate, for seeding an editable date Input's
// value with however precise the stored value actually is: "2026",
// "09-2026", or (the usual case, and the default when `precision` is
// omitted — every date column predating collection_date_precision is a
// real full date) "05-09-2026".
export function formatPartialDateForEditing(isoDate: string, precision: DatePrecision = "day"): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const [, yyyy, mm, dd] = match;
  if (precision === "year") return yyyy;
  if (precision === "month") return `${mm}-${yyyy}`;
  return `${dd}-${mm}-${yyyy}`;
}

// Converts an ISO date (as read back from Postgres) to DD-MM-YYYY — the
// canonical, parseable shape parseDDMMYYYY above always accepts — for
// seeding an editable date Input's value (an edit dialog, or a table's
// edit-mode cell). For read-only display, use formatDateDisplay in
// date-format.ts instead, which spells the month out (e.g. "01 Oct
// 2021") so there's no day/month ambiguity to a reader. Passes through
// unrecognized input rather than throwing.
export function formatToDDMMYYYY(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const [, yyyy, mm, dd] = match;
  return `${dd}-${mm}-${yyyy}`;
}
