"use client";

import { useState } from "react";
import Papa from "papaparse";
import { RawRow, validateRow, normalizeHeaderKey } from "@/lib/validation";
import { PARTIAL_DATE_FORMAT_HELP } from "@/lib/dates";
import { ALL_FIELDS } from "@/lib/fields";
import { SampleCustomColumn, customColumnKey } from "@/lib/sample-custom-columns-store";
import { CsvFileInput } from "./csv-file-input";

// {id, label} is all this component reads off a custom column — generic
// over it (rather than hardcoding SampleCustomColumn) so Collections'
// CollectionCustomColumn, a differently-shaped type, can be passed through
// to onCustomColumnAdded too without an unsound cast.
type MinimalCustomColumn = { id: string; label: string };
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";

type PreviewRow = {
  row: RawRow;
  errors: string[];
  duplicateId?: string;
};

// Keyed by normalized form (see normalizeHeaderKey) rather than the exact
// key, so a CSV header can differ in case or use spaces instead of
// underscores and still be recognized as that predefined field.
const FIELD_KEY_BY_NORMALIZED_HEADER = new Map(
  ALL_FIELDS.map((f) => [normalizeHeaderKey(f.key), f.key])
);

// Renames every header in `row` that matches a predefined field (by its
// normalized form) to that field's exact key — e.g. a hand-edited
// "Collection Date" or "collection date" column both become
// "collection_date" — so validateRow and everything downstream can keep
// reading fields by their exact key regardless of how the header was
// cased or spaced in the file. A header that doesn't match anything is
// left exactly as it was, for remapUnmatchedHeaders (custom columns,
// matched by label) to handle below.
function canonicalizeRowHeaders(row: RawRow): RawRow {
  const next: RawRow = {};
  for (const [header, value] of Object.entries(row)) {
    const fieldKey = FIELD_KEY_BY_NORMALIZED_HEADER.get(normalizeHeaderKey(header));
    next[fieldKey ?? header] = value;
  }
  return next;
}

// Papa.parse(file, ...) hands the File straight to FileReader, which
// defaults to decoding it as UTF-8 — fine for a file that actually is
// UTF-8, but a CSV saved by an older/non-US spreadsheet export often
// isn't. Decoding non-UTF-8 bytes as UTF-8 doesn't error; it silently
// turns every accented byte into the U+FFFD replacement character, which
// then fails Locality's character check — looking exactly like an
// unsupported-alphabet problem when the real cause is the file's own
// encoding. There are two common single-byte culprits, and they need to
// be told apart rather than just picking one: Windows-1252 (Excel's
// plain "CSV" export on Windows) and Mac OS Roman (an older Mac export —
// e.g. a sheet with "Prévènquire" or "Pont Albières" saved that way).
// Windows-1252 leaves five byte values (0x81, 0x8D, 0x8F, 0x90, 0x9D)
// undefined, which real Windows-1252 text never actually contains since
// Windows itself never emits them; decoding one of those bytes is a
// reliable signal the file is something else, at which point Mac OS
// Roman is tried instead, since (unlike Windows-1252) it has a defined
// letter for every byte value and is the other encoding actually seen in
// the wild here.
async function readCsvText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    // Not valid UTF-8 — fall through to the single-byte encodings below.
  }
  const win1252 = new TextDecoder("windows-1252").decode(buffer);
  if (/[\u0080-\u009F]/.test(win1252)) {
    return new TextDecoder("macintosh").decode(buffer);
  }
  return win1252;
}

// Renames every key in `row` that's a header mapped to a custom column
// (i.e. wasn't a recognized field key) to "custom:<column id>" — the same
// shape insertSample/updateSample expect — leaving every recognized key
// untouched.
function remapUnmatchedHeaders(row: RawRow, headerToColumnId: Map<string, string>): RawRow {
  const next: RawRow = {};
  for (const [key, value] of Object.entries(row)) {
    const columnId = headerToColumnId.get(key);
    next[columnId ? customColumnKey(columnId) : key] = value;
  }
  return next;
}

export function ImportDialog<Column extends MinimalCustomColumn = SampleCustomColumn>({
  takenIdentifiers,
  onStage,
  customColumns = [],
  onCustomColumnAdded,
  projectId,
  apiBase = "/api/samples/custom-columns",
}: {
  takenIdentifiers: string[];
  onStage: (rows: RawRow[]) => void;
  // Existing "Other: specify" custom columns, reused by exact label match
  // instead of creating a duplicate — optional so a caller with nowhere to
  // attach sample-scoped values can leave both out, in which case an
  // unrecognized header is just left as-is.
  customColumns?: Column[];
  onCustomColumnAdded?: (column: Column) => void;
  // Set from a project's Samples tab so a column created here for an
  // unrecognized header is scoped to that project, same as
  // ManageSampleColumnsDialog's own projectId prop. Collections' own
  // staging flow leaves this unset and points apiBase at its own
  // collection-scoped endpoint instead.
  projectId?: string;
  // Defaults to the account-wide/project-scoped sample custom columns
  // endpoint; Collections' own "Add samples" flow passes its own
  // /api/collections/[id]/custom-columns instead, since a collection's
  // samples live in a separate table with their own custom-column scope.
  apiBase?: string;
}) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [unmatchedHeaders, setUnmatchedHeaders] = useState<string[]>([]);
  const [staging, setStaging] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);

  function reset() {
    setPreview(null);
    setFileName(null);
    setUnmatchedHeaders([]);
    setStageError(null);
  }

  function handleFile(file: File) {
    setFileName(file.name);
    setStageError(null);
    readCsvText(file).then((text) => {
      Papa.parse<RawRow>(text, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const seen = new Set(takenIdentifiers);
          const rows: PreviewRow[] = results.data.map((rawRow) => {
            const row = canonicalizeRowHeaders(rawRow);
            const { errors, duplicateId } = validateRow(row, seen);
            const id = row.primary_identifier?.trim();
            if (id && errors.length === 0) seen.add(id);
            return { row, errors, duplicateId };
          });
          setPreview(rows);
          const headers = results.meta.fields ?? [];
          setUnmatchedHeaders(
            onCustomColumnAdded
              ? headers.filter((h) => h && !FIELD_KEY_BY_NORMALIZED_HEADER.has(normalizeHeaderKey(h)))
              : []
          );
        },
      });
    });
  }

  // Any header that isn't one of the predefined field keys gets its own
  // custom column (reusing one that already has that exact label, rather
  // than creating a duplicate on a repeat import) — same "Other: specify"
  // columns the Manage columns dialog creates, just created here instead.
  async function handleAddToStaging() {
    if (!preview) return;
    setStaging(true);
    setStageError(null);
    try {
      const headerToColumnId = new Map<string, string>();
      for (const column of customColumns) headerToColumnId.set(column.label, column.id);
      for (const header of unmatchedHeaders) {
        if (headerToColumnId.has(header)) continue;
        const res = await fetch(apiBase, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: header, projectId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStageError(data.errors?.join(" ") ?? `Couldn't create a column for "${header}".`);
          return;
        }
        headerToColumnId.set(header, data.column.id);
        onCustomColumnAdded?.(data.column);
      }

      const validRows = preview
        .filter((p) => p.errors.length === 0)
        .map((p) => remapUnmatchedHeaders(p.row, headerToColumnId));
      onStage(validRows);
      setOpen(false);
      reset();
    } catch {
      setStageError("Couldn't reach the server.");
    } finally {
      setStaging(false);
    }
  }

  const duplicateIds = [
    ...new Set(
      (preview ?? [])
        .map((p) => p.duplicateId)
        .filter((id): id is string => Boolean(id))
    ),
  ];
  const hasDuplicates = duplicateIds.length > 0;
  const validCount = preview?.filter((p) => p.errors.length === 0).length ?? 0;
  const invalidCount = (preview?.length ?? 0) - validCount;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Import CSV</Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import samples from CSV</DialogTitle>
          <DialogDescription>
            This stages rows below — nothing is saved to the database until
            you upload the staged batch. Sample ID and species are the only
            required columns; dates must be {PARTIAL_DATE_FORMAT_HELP}. Duplicate
            Sample IDs block the whole file rather than being skipped.
          </DialogDescription>
        </DialogHeader>

        <CsvFileInput onFile={handleFile} />

        {preview && (
          <>
            {hasDuplicates && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <p className="font-medium">
                  Duplicate Sample ID{duplicateIds.length === 1 ? "" : "s"}{" "}
                  found — fix your file before staging it:
                </p>
                <p className="mt-1">{duplicateIds.join(", ")}</p>
              </div>
            )}

            {unmatchedHeaders.length > 0 && (
              <div className="rounded-md border border-border bg-muted p-3 text-sm">
                <p>
                  Column name{unmatchedHeaders.length === 1 ? "" : "s"}{" "}
                  <span className="font-medium">{unmatchedHeaders.join(", ")}</span>{" "}
                  {unmatchedHeaders.length === 1 ? "does" : "do"} not exist in the predefined
                  selection — custom column{unmatchedHeaders.length === 1 ? "" : "s"} will be
                  created for {unmatchedHeaders.length === 1 ? "it" : "them"} when you stage this
                  file. If the data actually matches one of the predefined columns, please use
                  that column&apos;s key as the header instead.
                </p>
              </div>
            )}

            {stageError && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                {stageError}
              </div>
            )}

            <div className="text-sm">
              <span className="font-medium">{fileName}</span> —{" "}
              {validCount} row{validCount === 1 ? "" : "s"} ready,{" "}
              {invalidCount > 0 && (
                <span className="text-destructive">
                  {invalidCount} with errors
                </span>
              )}
              {invalidCount === 0 && "no errors"}
            </div>
            <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Row</TableHead>
                    <TableHead>Sample ID</TableHead>
                    <TableHead>Species</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.map((p, i) => (
                    <TableRow key={i}>
                      <TableCell>{i + 1}</TableCell>
                      <TableCell>{p.row.primary_identifier || "—"}</TableCell>
                      <TableCell>{p.row.species || "—"}</TableCell>
                      <TableCell>
                        {p.errors.length === 0 ? (
                          <span className="text-green-600">OK</span>
                        ) : (
                          <span className="text-destructive">
                            {p.errors.join("; ")}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        <DialogFooter>
          <Button
            onClick={handleAddToStaging}
            disabled={!preview || validCount === 0 || hasDuplicates || staging}
          >
            {staging ? "Staging..." : `Stage ${validCount} valid row(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
