import { OPTIONAL_FIELDS } from "./fields";
import { parsePartialDate, PARTIAL_DATE_FORMAT_HELP } from "./dates";

export type RawRow = Record<string, string>;

export type RowValidation = {
  errors: string[];
  // Set only when the row's Sample ID collides with the database or with
  // another row in the same upload — callers use this to hard-block an
  // entire import rather than just skipping the one row.
  duplicateId?: string;
};

function isBlank(value: string | undefined): boolean {
  return value === undefined || value.trim() === "";
}

// Common spreadsheet conventions for "no data here" — treated the same
// as an empty cell for Latitude, Longitude, and Locality, the fields
// that have to tell "missing" apart from "a real value" to decide
// whether a sample is locatable at all (see latProvided/lonProvided/
// localityProvided below). "-" only matches as a lone hyphen, not a
// hyphenated place name (or a negative-sign prefix on a coordinate).
const MISSING_DATA_TOKENS = new Set(["na", "n/a", "not applicable", "-"]);

export function isMissingDataValue(value: string | undefined): boolean {
  if (value === undefined) return false;
  return MISSING_DATA_TOKENS.has(value.trim().toLowerCase());
}

// A CSV header's comparison key — case-insensitive, and treating a run of
// spaces and/or underscores as interchangeable — so "primary_identifier",
// "Primary Identifier", and "PRIMARY_IDENTIFIER" all match the same
// predefined field, rather than only the exact snake_case key Download
// template/Export CSV produce.
export function normalizeHeaderKey(header: string): string {
  return header.trim().toLowerCase().replace(/[\s_]+/g, "_");
}

// Keeps Sample IDs safe to use as-is in filenames, URLs, and CSV exports —
// no spaces or punctuation that would need escaping anywhere downstream.
const SAMPLE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

// Every printable character on a standard keyboard (space through tilde —
// letters, digits, and all the punctuation/symbol keys, backslash
// included) plus Latin-1 Supplement letters, which covers accented vowels
// and consonants used across Western/Central European place names (é, ü,
// ñ, ç, å, ø, æ, œ...) and the German eszett (ß), plus Latin Extended-A
// (U+0100-017F), which covers the extra Latin letters Polish and other
// Latin-script Slavic languages add on top of those (Polish ą, ć, ę, ł,
// ń, ś, ź, ż; Czech/Slovak č, ď, ě, ľ, ň, ř, š, ť, ů, ž; Croatian/
// Slovenian č, đ, š, ž...). Other scripts (Cyrillic, Greek, CJK, etc.)
// aren't supported yet. The ×/÷ gaps exclude the multiplication/division
// signs that sit inside the Latin-1 block but aren't letters.
const LOCALITY_CHAR_PATTERN = /[\x20-\x7EÀ-ÖØ-öø-ÿĀ-ſ]/;

function findUnsupportedLocalityChars(value: string): string[] {
  const found = new Set<string>();
  for (const char of value) {
    if (!LOCALITY_CHAR_PATTERN.test(char)) found.add(char);
  }
  return [...found];
}

// Shared by both the client-side staging preview and the server-side
// commit, so "what counts as a valid row" is defined in exactly one place.
export function validateRow(
  row: RawRow,
  existingIds: Set<string>
): RowValidation {
  const errors: string[] = [];
  let duplicateId: string | undefined;

  const id = row.primary_identifier?.trim();
  if (isBlank(id)) {
    errors.push("Sample ID is required");
  } else if (!SAMPLE_ID_PATTERN.test(id)) {
    errors.push(
      "Sample ID can only contain letters, numbers, hyphens (-), and underscores (_) — no spaces or other characters"
    );
  } else if (existingIds.has(id)) {
    errors.push(`Sample ID "${id}" already exists`);
    duplicateId = id;
  }

  if (isBlank(row.species)) {
    errors.push("Species is required");
  }

  // Location is entirely optional — Sample ID and Species are the only
  // required fields. Latitude/longitude/locality are just format-checked
  // when they're actually given.
  const latProvided = !isBlank(row.latitude) && !isMissingDataValue(row.latitude);
  const lonProvided = !isBlank(row.longitude) && !isMissingDataValue(row.longitude);
  const localityProvided = !isBlank(row.locality) && !isMissingDataValue(row.locality);

  if (localityProvided) {
    const badChars = findUnsupportedLocalityChars(row.locality);
    if (badChars.length > 0) {
      const list = badChars.map((c) => `"${c}"`).join(", ");
      errors.push(
        `Locality contains unsupported character(s): ${list}. Accented Latin letters (é, ü, ñ, ą, č, ż, etc.) and ß are supported; other alphabets aren't yet.`
      );
    }
  }

  if (latProvided !== lonProvided) {
    errors.push("Latitude and longitude must both be provided, or both left blank");
  } else if (latProvided && lonProvided) {
    const lat = Number(row.latitude);
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      errors.push("Latitude must be a number between -90 and 90");
    }
    const lng = Number(row.longitude);
    if (Number.isNaN(lng) || lng < -180 || lng > 180) {
      errors.push("Longitude must be a number between -180 and 180");
    }
  }

  for (const field of OPTIONAL_FIELDS) {
    const raw = row[field.key];
    if (isBlank(raw)) continue;
    if (field.type === "date") {
      if (parsePartialDate(raw) === null) {
        errors.push(`${field.label} must be a valid date in ${PARTIAL_DATE_FORMAT_HELP} format`);
      }
    } else if (field.type === "select" && field.options) {
      const matches = field.caseInsensitive
        ? field.options.some((option) => option.toLowerCase() === raw.toLowerCase())
        : field.options.includes(raw);
      if (!matches) {
        errors.push(`${field.label} must be one of: ${field.options.join(", ")}`);
      }
    }
  }

  return { errors, duplicateId };
}

export function buildTemplateHeaders(selectedOptionalKeys: string[]): string[] {
  const optional = OPTIONAL_FIELDS.filter((f) =>
    selectedOptionalKeys.includes(f.key)
  ).map((f) => f.key);
  return ["primary_identifier", "species", ...optional];
}
