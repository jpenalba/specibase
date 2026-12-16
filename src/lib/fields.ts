export type FieldType = "text" | "date" | "number" | "select";

export type FieldDef = {
  key: string;
  label: string;
  type: FieldType;
  description?: string;
  // Required (and exhaustive — no free-typed values allowed) when type is
  // "select". Each option is both the stored value and its own display
  // label, so CSV import/export and the database stay human-readable
  // without a separate value/label lookup.
  options?: string[];
  // Only meaningful when type is "select". The Add/Edit dialogs always use
  // a <select> (so casing is never ambiguous there), but a CSV import cell
  // is free text — this lets a value like "modern" or "MODERN" still match
  // the "Modern" option instead of being rejected. Matching is
  // case-insensitive; the canonical option casing is still what's stored
  // (see normalizeFieldsForStorage in samples-store.ts).
  caseInsensitive?: boolean;
  // Only meaningful when type is "select". Extra accepted spellings for a
  // CSV import cell, keyed lowercase ("m") mapping to the canonical option
  // ("Male") that gets stored — checked case-insensitively against
  // whatever was actually typed (see resolveSelectOption), independently
  // of `caseInsensitive` above (which only widens matching against the
  // options themselves, not a shorthand for one of them).
  aliases?: Record<string, string>;
  // What an explicitly-blank value for this field normalizes to on
  // insert/update, instead of just storing null the way a blank optional
  // field otherwise does — for a field (like Sex) where "not given" and
  // one of its own options really are the same thing. See
  // normalizeFieldsForStorage in samples-store.ts, which is the only
  // place this is read.
  blankDefault?: string;
};

// Resolves a free-typed cell value (CSV import, or a hand-typed value
// before it's been normalized) to one of `field.options`'s canonical
// values — via an exact match, one of field.aliases (e.g. "m" -> "Male"),
// or a case-insensitive match against the options themselves (only if
// field.caseInsensitive) — or null if it matches none of those. Shared by
// validateRow (to accept/reject a row) and normalizeFieldsForStorage (to
// canonicalize what's actually stored), so the two can never disagree
// about what counts as a valid value.
export function resolveSelectOption(field: FieldDef, raw: string): string | null {
  if (!field.options) return null;
  if (field.options.includes(raw)) return raw;
  const lower = raw.toLowerCase();
  if (field.aliases?.[lower]) return field.aliases[lower];
  if (field.caseInsensitive) {
    const match = field.options.find((option) => option.toLowerCase() === lower);
    if (match) return match;
  }
  return null;
}

// Always required, always shown, never toggleable.
export const REQUIRED_FIELDS: FieldDef[] = [
  { key: "primary_identifier", label: "Sample ID", type: "text" },
  { key: "species", label: "Species", type: "text" },
];

// Everything else is opt-in per lab/project: tick which of these to
// show as table columns and include in the downloadable CSV template.
// Add more entries here as the lab's workflow needs grow — nothing
// else in the app needs to change to pick up a new optional field.
export const OPTIONAL_FIELDS: FieldDef[] = [
  { key: "latitude", label: "Latitude", type: "number" },
  { key: "longitude", label: "Longitude", type: "number" },
  {
    key: "locality",
    label: "Locality",
    type: "text",
    description: "A place name — not required even if latitude/longitude are left blank",
  },
  {
    key: "subspecies",
    label: "Subspecies",
    type: "text",
    description: "Free text — GBIF's infraspecific coverage is patchy, so this is never required to match",
  },
  {
    key: "genus",
    label: "Genus",
    type: "text",
    description: "Auto-filled from GBIF when Species is matched there; editable by hand otherwise",
  },
  { key: "family", label: "Family", type: "text", description: "Auto-filled from GBIF when Species is matched there" },
  {
    key: "taxon_order",
    label: "Order",
    type: "text",
    description: "Auto-filled from GBIF when Species is matched there",
  },
  {
    key: "taxon_class",
    label: "Class",
    type: "text",
    description: "Auto-filled from GBIF when Species is matched there",
  },
  { key: "collection_date", label: "Collection date", type: "date" },
  { key: "country", label: "Country", type: "text" },
  {
    key: "specimen_age",
    label: "Modern/Historical",
    type: "select",
    options: ["Modern", "Historical"],
    caseInsensitive: true,
    description: "Whether this is a fresh field-collected specimen or a historical/museum one",
  },
  {
    key: "sex",
    label: "Sex",
    type: "select",
    options: ["Male", "Female", "Unknown"],
    caseInsensitive: true,
    aliases: { m: "Male", f: "Female", u: "Unknown", unk: "Unknown" },
    blankDefault: "Unknown",
  },
  { key: "museum_voucher", label: "Museum voucher", type: "text" },
  {
    key: "institution",
    label: "Institution/repository",
    type: "text",
    description: "Where the specimen or voucher is physically held (e.g. a museum or collection code)",
  },
  { key: "field_number", label: "Field number", type: "text" },
  {
    key: "secondary_number",
    label: "Secondary number",
    type: "text",
    description: "Any other identifier that doesn't fit Museum voucher or Field number",
  },
  { key: "collector", label: "Collector", type: "text" },
  { key: "tissue_type", label: "Tissue type", type: "text" },
  {
    key: "preservation_method",
    label: "Preservation method",
    type: "text",
    description: "How the tissue was preserved (e.g. ethanol, frozen, RNAlater, dried)",
  },
  { key: "storage_location", label: "Storage location", type: "text" },
  {
    key: "repository_accession",
    label: "Data repository accession",
    type: "text",
    description: "Accession ID from GenBank, ENA, DDBJ, or another sequence data repository",
  },
  { key: "notes", label: "Notes", type: "text" },
];

// Pre-ticked when someone first opens the app; still fully editable.
// Latitude/longitude lead the list even though they're not required —
// most labs do have coordinates and want them visible by default; locality
// is left off since it's redundant with coordinates for most uploads.
export const DEFAULT_OPTIONAL_KEYS = [
  "latitude",
  "longitude",
  "collection_date",
  "country",
  "secondary_number",
  "notes",
];

export const ALL_FIELDS: FieldDef[] = [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS];

export function optionalFieldByKey(key: string): FieldDef | undefined {
  return OPTIONAL_FIELDS.find((f) => f.key === key);
}

// Fields a project's Samples-tab map can color/shape markers by (see
// marker-style.ts) — every text or select field a sample can have,
// required or optional, except the sample ID itself (unique per sample, so
// grouping by it would just assign every marker its own color). Date/number
// fields aren't included since they don't read as discrete categories.
// Adding a new text/select OPTIONAL_FIELDS entry (a population/subspecies
// column, say) makes it available here automatically.
export const MARKER_STYLE_FIELDS: FieldDef[] = [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS].filter(
  (f) => (f.type === "text" || f.type === "select") && f.key !== "primary_identifier"
);

export function markerStyleFieldByKey(key: string): FieldDef | undefined {
  return MARKER_STYLE_FIELDS.find((f) => f.key === key);
}

// The full set of columns currently shown for a table/popup/etc, given
// which optional fields are ticked — used by anywhere that needs to know
// "every field visible right now," not just the table.
export function getVisibleColumns(visibleOptionalKeys: string[]): FieldDef[] {
  return [
    ...REQUIRED_FIELDS,
    ...visibleOptionalKeys
      .map((key) => optionalFieldByKey(key))
      .filter((f): f is FieldDef => Boolean(f)),
  ];
}
