import { DatePrecision } from "./dates";

// Hyphen, slash, backslash, comma, or period — same flexible separator
// set dates.ts's parseDDMMYYYY accepts for the app's real `date` columns,
// so a free-typed "Date" column here (a plain text field, not a real
// date column) reads the same way regardless of which separator was used
// to type it.
const DMY_DATE = /^(\d{1,2})[-/\\.,](\d{1,2})[-/\\.,](\d{4})$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTH_ABBREVIATIONS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// The Detailed view's "Date" columns are entered as dd-mm-yyyy (any of
// -, /, \, comma, or period as the separator — unambiguous to type) but
// read as "01 Jan 1970" once locked, so nobody has to guess whether a
// bare numeric date is day-first or month-first. Also accepts the
// yyyy-mm-dd shape a "Date" column stored before it was a plain text
// field, so anything entered that way still reads correctly. Anything
// else (free-typed text, empty, a value still mid-edit) is left as-is.
//
// `precision` (default "day", same as every date column predating
// collection_date_precision) renders a sample's collection date no more
// precisely than it's actually known — "2026" or "Sep 2026" rather than a
// specific day that was never given. Irrelevant to any other date field
// in the app, which are always full dates.
export function formatDateDisplay(value: string, precision: DatePrecision = "day"): string {
  if (precision !== "day") {
    const iso = value.match(ISO_DATE);
    if (iso) {
      const [, year, month] = iso;
      if (precision === "year") return year;
      const monthName = MONTH_ABBREVIATIONS[Number(month) - 1];
      return monthName ? `${monthName} ${year}` : `${month}/${year}`;
    }
  }
  const dmy = value.match(DMY_DATE);
  if (dmy) {
    const [, day, month, year] = dmy;
    return formatParts(day, month, year);
  }
  const iso = value.match(ISO_DATE);
  if (iso) {
    const [, year, month, day] = iso;
    return formatParts(day, month, year);
  }
  return value;
}

function formatParts(day: string, month: string, year: string): string {
  const monthIndex = Number(month) - 1;
  const monthName = MONTH_ABBREVIATIONS[monthIndex];
  if (!monthName) return `${day}/${month}/${year}`;
  return `${day.padStart(2, "0")} ${monthName} ${year}`;
}

// A Bioinformatic-notes block's "written on" date, auto-set from its
// created_at timestamp — the same "01 Jan 1970" style as
// formatDateDisplay, read in the viewer's local time zone since that's
// the calendar day they'd recognize as "when I wrote this".
export function formatTimestampDisplay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = String(date.getDate()).padStart(2, "0");
  const monthName = MONTH_ABBREVIATIONS[date.getMonth()];
  return `${day} ${monthName} ${date.getFullYear()}`;
}
