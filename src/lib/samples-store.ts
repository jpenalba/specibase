import { getSupabase } from "./supabase";
import { OPTIONAL_FIELDS, FieldDef, optionalFieldByKey, resolveSelectOption } from "./fields";
import { RawRow, validateRow, isMissingDataValue } from "./validation";
import { parsePartialDate, formatPartialDateForEditing, DatePrecision } from "./dates";
import { matchGbifSpeciesBatch, applyGbifClassificationToRow } from "./gbif";
import { customColumnIdFromKey, customColumnKey, listAllCustomValues, upsertCustomValues } from "./sample-custom-columns-store";

const TABLE = "samples";

export type SampleRecord = {
  id: string;
  created_at: string;
  primary_identifier: string;
  species: string;
  latitude?: number;
  longitude?: number;
  [optionalField: string]: string | number | undefined;
};

// Turns a stored record back into the string-keyed shape an editable form
// or table cell works with — the inverse of the insert/update normalization
// below. Only pulls the given columns, so a caller editing just the
// currently-visible table columns doesn't have to know about the rest.
export function sampleToRawRow(sample: SampleRecord, columns: FieldDef[]): RawRow {
  const row: RawRow = {};
  for (const col of columns) {
    const raw = sample[col.key];
    if (raw === undefined || raw === null || raw === "") {
      row[col.key] = "";
      continue;
    }
    row[col.key] =
      col.type === "date"
        ? formatPartialDateForEditing(String(raw), sample[`${col.key}_precision`] as DatePrecision | undefined)
        : String(raw);
  }
  return row;
}

export async function readSamples(ownerId: string): Promise<SampleRecord[]> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("owner_id", ownerId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const samples = (data ?? []) as SampleRecord[];
  return attachCustomValues(samples, await listAllCustomValues());
}

// A head-count query (no rows actually returned) rather than
// readSamples(ownerId).length — used by the home page's stat, which has
// no use for the full rows themselves.
export async function countSamples(ownerId: string): Promise<number> {
  const { count, error } = await getSupabase()
    .from(TABLE)
    .select("*", { count: "exact", head: true })
    .eq("owner_id", ownerId)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// Which of `sampleIds` the given account actually owns — used as a
// defense-in-depth check before linking samples into a project (an Editor
// can link one of their own existing samples in; the picker offering them
// already only shows their own, per Phase 3 route wiring, but a crafted
// request shouldn't be able to link someone else's).
export async function filterOwnedSampleIds(ownerId: string, sampleIds: string[]): Promise<string[]> {
  if (sampleIds.length === 0) return [];
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("id")
    .eq("owner_id", ownerId)
    .in("id", sampleIds);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.id as string);
}

// Every sample linked to a project, regardless of who owns it — unlike
// readSamples above, not scoped to one account. A project's Samples tab
// shows everyone's contributions to it (see AUTH_AND_PERMISSIONS_PLAN.md:
// "linked into Project X via sample_projects so everyone on that project
// can see and edit it there"), gated by project role rather than
// ownership — the caller checks that before calling this.
export async function readProjectSamples(projectId: string): Promise<SampleRecord[]> {
  const { data: links, error: linksError } = await getSupabase()
    .from("sample_projects")
    .select("sample_id")
    .eq("project_id", projectId);
  if (linksError) throw new Error(linksError.message);
  const sampleIds = (links ?? []).map((l) => l.sample_id as string);
  if (sampleIds.length === 0) return [];

  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .in("id", sampleIds)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const samples = (data ?? []) as SampleRecord[];
  return attachCustomValues(samples, await listAllCustomValues());
}

// Merges "Other: specify" custom field values onto their sample under
// `custom:<column id>` — see sample-custom-columns-store.ts — so every
// caller (the table, CSV export, marker style) can read one via plain
// `sample[key]`, same as any preset field.
function attachCustomValues(
  samples: SampleRecord[],
  values: { column_id: string; sample_id: string; value: string | null }[]
): SampleRecord[] {
  if (values.length === 0) return samples;
  const bySampleId = new Map<string, { column_id: string; value: string | null }[]>();
  for (const v of values) {
    const list = bySampleId.get(v.sample_id) ?? [];
    list.push(v);
    bySampleId.set(v.sample_id, list);
  }
  for (const sample of samples) {
    for (const v of bySampleId.get(sample.id) ?? []) {
      if (v.value !== null) sample[customColumnKey(v.column_id)] = v.value;
    }
  }
  return samples;
}

// Filtered by deleted_at so a deleted sample's ID is free to reuse right
// away — matches the database's own partial unique index (see
// supabase/migrations/0042_samples_cleanup.sql). Scoped to one owner,
// since Sample IDs only need to be unique within one account's own
// database.
export async function existingIdentifiers(ownerId: string): Promise<Set<string>> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("primary_identifier")
    .eq("owner_id", ownerId)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((row) => row.primary_identifier as string));
}

// Cleanup needed before a validated row is actually written: dates are
// entered/validated as DD-MM-YYYY but stored as ISO (a Postgres `date`
// column parses dash-separated strings ambiguously), a case-insensitive
// select field (see FieldDef.caseInsensitive in fields.ts) needs whatever
// casing the CSV used mapped back to the option's canonical casing, since
// that's what the database's own check constraint requires, and a
// "na"/"n/a"/"not applicable"/"-" Locality (see isMissingDataValue in
// validation.ts, which already lets these pass validateRow as if the
// cell were blank) is stored as an actually-blank cell rather than that
// placeholder text. Exported for collections-store.ts's own samples
// table, which needs the same conversions.
export function normalizeFieldsForStorage(fields: RawRow): RawRow {
  const normalized: RawRow = { ...fields };
  for (const field of OPTIONAL_FIELDS) {
    // Checked before reading `raw` — once that read happens below, an
    // absent key and a present-but-empty one both look like `undefined`/
    // falsy, but only the latter should fall back to `blankDefault`
    // (e.g. Sex, where leaving it blank means Unknown — not "this lab
    // doesn't track Sex at all", which is what a column missing entirely
    // from a CSV, or a field never shown in a form, means instead).
    const wasProvided = field.key in normalized;
    const raw = normalized[field.key];
    if (!raw) {
      if (wasProvided && field.blankDefault !== undefined) {
        normalized[field.key] = field.blankDefault;
      } else {
        // Deleted outright rather than left as "" — insertSample/
        // insertCollectionSample spread this object straight into the
        // insert payload, and an empty string is valid for a text column
        // but not a typed one like collection_date (Postgres rejects it:
        // "invalid input syntax for type date"), which previously
        // surfaced as a row silently stuck in staging with no visible
        // reason. updateSample already treats a blank field as null for
        // the same reason; this keeps a fresh insert consistent with
        // that instead of storing "" where an edit of the same field
        // would store null.
        delete normalized[field.key];
      }
      continue;
    }
    if (field.type === "date") {
      // A field of type "date" always has a companion `<key>_precision`
      // column (see 0051_collection_date_precision.sql) — set here so it
      // rides along with every insert/update that touches the date
      // itself, rather than being a separate thing callers have to
      // remember to keep in sync.
      const parsed = parsePartialDate(raw);
      if (parsed) {
        normalized[field.key] = parsed.iso;
        normalized[`${field.key}_precision`] = parsed.precision;
      }
    } else if (field.type === "select" && field.options) {
      const canonical = resolveSelectOption(field, raw);
      if (canonical) normalized[field.key] = canonical;
    }
  }
  if (isMissingDataValue(normalized.locality)) {
    normalized.locality = "";
  }
  return normalized;
}

export type InsertResult =
  | { ok: true; sample: SampleRecord }
  | { ok: false; errors: string[] };

export async function insertSample(row: RawRow, ownerId: string): Promise<InsertResult> {
  const existingIds = await existingIdentifiers(ownerId);
  const { errors } = validateRow(row, existingIds);
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const { primary_identifier, species, latitude, longitude, ...rest } = row;
  // "custom:<column id>" keys aren't real columns on `samples` — pull them
  // out before building the insert payload and write them to
  // sample_custom_values separately once the sample itself exists.
  const customEntries = Object.entries(rest).filter(([key]) => customColumnIdFromKey(key) !== null);
  for (const [key] of customEntries) delete rest[key];

  const insertValues: Record<string, string | number> = {
    owner_id: ownerId,
    primary_identifier: primary_identifier.trim(),
    species: species.trim(),
    ...normalizeFieldsForStorage(rest),
  };
  // Coordinates are optional (see validateRow) — omit them rather than
  // storing Number("") as 0, which would be a real, wrong latitude.
  // "na"/"n/a"/etc (isMissingDataValue) are omitted the same way, rather
  // than storing Number("na") as NaN.
  if (latitude?.trim() && !isMissingDataValue(latitude)) insertValues.latitude = Number(latitude);
  if (longitude?.trim() && !isMissingDataValue(longitude)) insertValues.longitude = Number(longitude);

  const { data, error } = await getSupabase()
    .from(TABLE)
    .insert(insertValues)
    .select()
    .single();

  if (error) {
    // Unique-violation race (two imports landing the same ID at once) —
    // everything else was already caught by validateRow above.
    if (error.code === "23505") {
      return {
        ok: false,
        errors: [`Sample ID "${primary_identifier.trim()}" already exists`],
      };
    }
    return { ok: false, errors: [error.message] };
  }

  const sample = data as SampleRecord;
  if (customEntries.length > 0) {
    const upserted = await upsertCustomValues(
      customEntries.map(([key, value]) => ({
        column_id: customColumnIdFromKey(key)!,
        sample_id: sample.id,
        value: value?.trim() ? value.trim() : null,
      }))
    );
    for (const v of upserted) {
      if (v.value !== null) sample[customColumnKey(v.column_id)] = v.value;
    }
  }

  return { ok: true, sample };
}

// Partial update — only fields present as keys in `row` are changed, so a
// caller that only knows about a subset of columns (e.g. an editable
// table showing just the currently-visible optional fields) can't
// accidentally wipe out a column it never displayed.
export async function updateSample(
  id: string,
  rawRow: RawRow,
  ownerId: string
): Promise<InsertResult> {
  const { data: current, error: fetchError } = await getSupabase()
    .from(TABLE)
    .select("primary_identifier")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (fetchError) return { ok: false, errors: [fetchError.message] };
  if (!current) return { ok: false, errors: ["Sample not found"] };

  // The Sample ID can't be changed once created — the only way to retire
  // one is to delete the row (see deleteSample). Whatever the caller sent
  // for it is overridden with the value already on file, both so
  // validateRow always sees a valid, non-colliding ID regardless of what
  // was submitted, and so the patch loop below never touches the column.
  const row = { ...rawRow, primary_identifier: current.primary_identifier as string };

  const existingIds = await existingIdentifiers(ownerId);
  existingIds.delete(current.primary_identifier as string);
  const { errors } = validateRow(row, existingIds);
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const normalized = normalizeFieldsForStorage(row);
  const patch: Record<string, string | number | null> = {};
  // "custom:<column id>" keys aren't real columns on `samples` — collected
  // here and written to sample_custom_values separately below, instead of
  // going into the same patch as everything else.
  const customUpdates: { column_id: string; sample_id: string; value: string | null }[] = [];
  for (const key of Object.keys(rawRow)) {
    const customColumnId = customColumnIdFromKey(key);
    if (customColumnId) {
      const value = normalized[key]?.trim();
      customUpdates.push({ column_id: customColumnId, sample_id: id, value: value ? value : null });
    } else if (key === "primary_identifier") {
      continue;
    } else if (key === "species") {
      patch.species = normalized.species.trim();
    } else if (key === "latitude" || key === "longitude") {
      const value = normalized[key];
      patch[key] = value?.trim() && !isMissingDataValue(value) ? Number(value) : null;
    } else {
      const value = normalized[key]?.trim();
      patch[key] = value ? value : null;
      // The date field's own key is in rawRow (whatever was typed/blanked
      // in the form), but its companion precision column only ever gets
      // set by normalizeFieldsForStorage above — never read straight off
      // rawRow — so it has to be patched here explicitly alongside it.
      if (optionalFieldByKey(key)?.type === "date") {
        patch[`${key}_precision`] = value ? (normalized[`${key}_precision`] ?? "day") : null;
      }
    }
  }

  const { data, error } =
    Object.keys(patch).length > 0
      ? await getSupabase().from(TABLE).update(patch).eq("id", id).select().single()
      : await getSupabase().from(TABLE).select().eq("id", id).single();

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        errors: [`Sample ID "${current.primary_identifier}" already exists`],
      };
    }
    return { ok: false, errors: [error.message] };
  }

  const sample = data as SampleRecord;
  if (customUpdates.length > 0) {
    const upserted = await upsertCustomValues(customUpdates);
    for (const v of upserted) {
      if (v.value !== null) sample[customColumnKey(v.column_id)] = v.value;
    }
  }

  return { ok: true, sample };
}

export type DeleteResult =
  | { ok: true; primaryIdentifier: string }
  | { ok: false; errors: string[] };

// Soft-delete — sets deleted_at rather than removing the row, so it never
// cascades into the sample's workflow history (see 0025_undo.sql) and can
// be reversed via restoreSample. Only affects a currently-live row, so
// deleting an already-deleted sample reports "not found" rather than
// silently no-op-ing. Returns the identifier of what was deleted so
// callers (the activity log) can name it without a separate lookup.
export async function deleteSample(id: string, ownerId: string): Promise<DeleteResult> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_id", ownerId)
    .is("deleted_at", null)
    .select("primary_identifier")
    .maybeSingle();
  if (error) return { ok: false, errors: [error.message] };
  if (!data) return { ok: false, errors: ["Sample not found"] };
  return { ok: true, primaryIdentifier: data.primary_identifier as string };
}

export type RestoreResult = { ok: true } | { ok: false; errors: string[] };

export async function restoreSample(id: string, ownerId: string): Promise<RestoreResult> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .update({ deleted_at: null })
    .eq("id", id)
    .eq("owner_id", ownerId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) {
    // 23505 = unique_violation — the Sample ID this row used to have was
    // freed up when it was deleted (see existingIdentifiers above), and
    // something else has since claimed it. A real conflict, not a bug:
    // surface it plainly rather than the raw constraint-violation message.
    if (error.code === "23505") {
      return {
        ok: false,
        errors: ["Can't restore — a sample with this ID already exists. Rename or delete that one first."],
      };
    }
    return { ok: false, errors: [error.message] };
  }
  if (!data) return { ok: false, errors: ["Sample not found, or wasn't deleted"] };
  return { ok: true };
}

export type BulkImportResult = {
  inserted: SampleRecord[];
  skipped: { row: number; errors: string[] }[];
  // Non-empty means no rows were inserted at all — a duplicate Sample ID
  // (within the file, or against the database) blocks the whole upload
  // rather than just being skipped like other row-level errors.
  duplicateIds: string[];
};

export async function insertSamplesBulk(
  rows: RawRow[],
  ownerId: string
): Promise<BulkImportResult> {
  const seen = await existingIdentifiers(ownerId);
  const duplicateIds = new Set<string>();

  for (const row of rows) {
    const id = row.primary_identifier?.trim();
    if (!id) continue;
    if (seen.has(id)) {
      duplicateIds.add(id);
    } else {
      seen.add(id);
    }
  }

  if (duplicateIds.size > 0) {
    return { inserted: [], skipped: [], duplicateIds: [...duplicateIds] };
  }

  // One GBIF lookup per distinct species in the batch, not per row.
  const taxonomyByName = await matchGbifSpeciesBatch(rows.map((r) => r.species ?? ""));

  const inserted: SampleRecord[] = [];
  const skipped: { row: number; errors: string[] }[] = [];

  // Inserted one at a time (rather than a single bulk write) so each
  // row is independently validated and a bad row doesn't sink the batch.
  for (const [index, row] of rows.entries()) {
    const result = await insertSample(applyGbifClassificationToRow(row, taxonomyByName), ownerId);
    if (result.ok) {
      inserted.push(result.sample);
    } else {
      skipped.push({ row: index, errors: result.errors });
    }
  }

  return { inserted, skipped, duplicateIds: [] };
}
