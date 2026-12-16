"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { RawRow } from "@/lib/validation";
import { SampleRecord } from "@/lib/samples-store";
import { SampleCustomColumn } from "@/lib/sample-custom-columns-store";
import { useOptionalFields } from "@/lib/use-optional-fields";
import { StagingTable, StagedSample } from "@/components/samples/staging-table";
import { AddSampleDialog } from "@/components/samples/add-sample-dialog";
import { TemplateDialog } from "@/components/samples/template-dialog";
import { ImportDialog } from "@/components/samples/import-dialog";
import { FieldPickerButton } from "@/components/samples/field-picker";
import { ProjectPicker, ProjectSelection } from "@/components/samples/project-picker";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";

function newClientId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

// The stage-then-upload flow shared by the Database page (samples not tied
// to any particular project — pass no fixedProjectId, and a ProjectPicker
// lets someone optionally associate the batch anyway) and a project's own
// Samples tab (fixedProjectId set, so every row lands in that project with
// no picker needed).
export function AddSamplesPanel({
  fixedProjectId,
  onUploaded,
  customColumns = [],
  onCustomColumnAdded,
}: {
  fixedProjectId?: string;
  onUploaded?: (inserted: SampleRecord[]) => void;
  // Existing "Other: specify" custom columns — shown as fillable fields in
  // the Add sample dialog, and reused (by exact label match) rather than
  // duplicated when a CSV import's header doesn't match a predefined
  // field. New ones are only ever created via Import CSV here or the
  // Manage columns dialog in edit mode, never from the Add sample dialog.
  customColumns?: SampleCustomColumn[];
  onCustomColumnAdded?: (column: SampleCustomColumn) => void;
}) {
  const { selected, toggle } = useOptionalFields(fixedProjectId);
  const [dbIdentifiers, setDbIdentifiers] = useState<string[]>([]);
  const [staged, setStaged] = useState<StagedSample[]>([]);
  const [projectSelection, setProjectSelection] = useState<ProjectSelection>({ mode: "none" });
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/samples/identifiers")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setDbIdentifiers(data.identifiers ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const takenIdentifiers = [
    ...dbIdentifiers,
    ...staged.map((s) => s.row.primary_identifier?.trim()).filter((id): id is string => Boolean(id)),
  ];

  function stageOne(row: RawRow) {
    setStaged((prev) => [...prev, { clientId: newClientId(), row }]);
    setMessage(null);
  }

  function stageMany(rows: RawRow[]) {
    setStaged((prev) => [...prev, ...rows.map((row) => ({ clientId: newClientId(), row }))]);
    setMessage(null);
  }

  function removeStaged(clientId: string) {
    setStaged((prev) => prev.filter((s) => s.clientId !== clientId));
  }

  async function handleUpload() {
    if (staged.length === 0) return;
    setUploading(true);
    setMessage(null);
    try {
      const projectId =
        fixedProjectId ?? (projectSelection.mode === "existing" ? projectSelection.projectId : undefined);
      const res = await fetch("/api/samples/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: staged.map((s) => s.row), projectId }),
      });
      const data = await res.json();

      if (data.duplicateIds?.length > 0) {
        setMessage({
          tone: "error",
          text: `Upload blocked — Sample ID(s) already in the database: ${data.duplicateIds.join(", ")}. Remove them from staging and try again.`,
        });
        return;
      }

      const inserted: SampleRecord[] = data.inserted ?? [];
      const insertedIds = new Set(inserted.map((s) => s.primary_identifier));
      setStaged((prev) => prev.filter((s) => !insertedIds.has(s.row.primary_identifier?.trim())));
      setDbIdentifiers((prev) => [...prev, ...insertedIds] as string[]);

      let text = `Uploaded ${insertedIds.size} sample(s).`;
      // Named by Sample ID and with the actual reason — `row` is this
      // row's index into the exact array just POSTed above, which is
      // `staged` in this same order, so a row stuck in staging (e.g. a
      // real validation or database error, not just a duplicate ID) is
      // now something the user can actually act on instead of a bare
      // count with no explanation.
      if (data.skipped?.length > 0) {
        const details = (data.skipped as { row: number; errors: string[] }[])
          .map(({ row, errors }) => {
            const sampleId = staged[row]?.row.primary_identifier?.trim();
            return `${sampleId ? `Sample ID "${sampleId}"` : `Row ${row + 1}`}: ${errors.join("; ")}`;
          })
          .join(" ");
        text += ` ${data.skipped.length} row(s) were skipped — they're still staged below. ${details}`;
      }
      if (data.errors?.length > 0) {
        text += ` ${data.errors.join(" ")}`;
      }
      setMessage({ tone: data.errors?.length > 0 || data.skipped?.length > 0 ? "error" : "success", text });
      if (inserted.length > 0) onUploaded?.(inserted);
    } catch {
      setMessage({ tone: "error", text: "Upload failed — check your connection and try again." });
    } finally {
      setUploading(false);
    }
  }

  const canUpload = staged.length > 0 && !uploading;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={cn("text-sm", staged.length === 0 ? "text-muted-foreground" : "font-medium text-destructive")}>
          {staged.length === 0
            ? "Stage samples here, then upload the batch."
            : `${staged.length} sample${staged.length === 1 ? "" : "s"} on the staging step. ` +
              "Check the data below, then click the Upload button when everything is correct."}
        </p>
        <div className="flex flex-wrap gap-2">
          <FieldPickerButton selected={selected} onToggle={toggle} />
          <ImportDialog
            takenIdentifiers={takenIdentifiers}
            onStage={stageMany}
            customColumns={customColumns}
            onCustomColumnAdded={onCustomColumnAdded}
            projectId={fixedProjectId}
          />
          <TemplateDialog selected={selected} onToggle={toggle} />
          <AddSampleDialog
            visibleOptionalKeys={selected}
            takenIdentifiers={takenIdentifiers}
            onStage={stageOne}
            customColumns={customColumns}
          />
        </div>
      </div>

      <StagingTable staged={staged} customColumns={customColumns} onRemove={removeStaged} />

      <Card>
        <CardHeader>
          <CardTitle>Upload staged batch</CardTitle>
          <CardDescription>
            {fixedProjectId
              ? "Nothing above is in the database yet."
              : "Nothing above is in the database yet. Choose whether to also associate this batch with a project, then upload."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {!fixedProjectId && (
            <ProjectPicker selection={projectSelection} onChange={setProjectSelection} />
          )}
          {message && (
            <div
              className={
                message.tone === "success"
                  ? "rounded-md border border-border bg-muted p-3 text-sm"
                  : "rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              }
            >
              {message.text}
            </div>
          )}
        </CardContent>
        <CardFooter>
          <Button onClick={handleUpload} disabled={!canUpload}>
            {uploading ? "Uploading..." : `Upload ${staged.length} sample(s) to database`}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
