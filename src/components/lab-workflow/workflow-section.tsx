"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import {
  LabWorkflow,
  LabWorkflowCustomColumn,
  LabWorkflowCustomValue,
  LabWorkflowDetailColumn,
  LabWorkflowDetailRow,
  LabWorkflowDetailValue,
  LabWorkflowEntry,
  LabWorkflowStep,
} from "@/lib/lab-workflows-store";
import { SampleRecord } from "@/lib/samples-store";
import { EntryStatus } from "@/lib/lab-workflow-status";
import { detailTableToCsv, downloadTextFile } from "@/lib/csv";
import { STEP_PRESETS } from "@/lib/lab-workflow-steps";
import { DETAIL_COLUMN_PRESETS, DetailColumnPreset } from "@/lib/lab-workflow-detail-columns";
import { WorkflowStatusBadge } from "./workflow-status-badge";
import { WorkflowDialog } from "./workflow-dialog";
import { ManageSamplesDialog } from "./manage-samples-dialog";
import { StepManagerDialog } from "./step-manager-dialog";
import { ManageColumnsDialog } from "./manage-columns-dialog";
import { ManageDetailColumnsDialog } from "./manage-detail-columns-dialog";
import { DetailImportDialog } from "./detail-import-dialog";
import { SimpleGrid } from "./simple-grid";
import { DetailTable } from "./detail-table";
import { Button } from "@/components/ui/button";
import { cn, compareIdentifiers } from "@/lib/utils";

type ViewMode = "simple" | "detailed";
type StepPresetLike = { key: string; label: string };
const PAGE_SIZES = [20, 50, 100] as const;

function mergeEntry(
  entries: LabWorkflowEntry[],
  stepId: string,
  sampleId: string,
  patch: Partial<Omit<LabWorkflowEntry, "id" | "step_id" | "sample_id">>
): LabWorkflowEntry[] {
  const index = entries.findIndex((e) => e.step_id === stepId && e.sample_id === sampleId);
  if (index === -1) {
    const created: LabWorkflowEntry = {
      id: `pending-${stepId}-${sampleId}`,
      step_id: stepId,
      sample_id: sampleId,
      updated_at: new Date().toISOString(),
      status: "not_started",
      method: null,
      date: null,
      performed_by: null,
      quantification: null,
      notes: null,
      ...patch,
    };
    return [...entries, created];
  }
  const next = entries.slice();
  next[index] = { ...next[index], ...patch };
  return next;
}

// One workflow's full grid, as its own self-contained section — the Lab
// workflow tab renders one of these per workflow, stacked, rather than
// each workflow living on its own page.
export function WorkflowSection({
  projectId,
  workflowId,
  allSamples,
  onDeleted,
  apiBase = "/api/lab-workflows",
  stepPresets = STEP_PRESETS,
  detailColumnPresets = DETAIL_COLUMN_PRESETS,
}: {
  projectId: string;
  workflowId: string;
  allSamples: SampleRecord[];
  // Called after this workflow is deleted (from its Edit dialog) so the
  // page can drop this section from the stacked list.
  onDeleted: () => void;
  // Defaults to Lab Workflow's own endpoint/vocabulary so existing callers
  // don't need to change; Bioinformatic Workflow passes "/api/bio-workflows"
  // plus BIO_STEP_PRESETS/BIO_DETAIL_COLUMN_PRESETS.
  apiBase?: string;
  stepPresets?: StepPresetLike[];
  detailColumnPresets?: DetailColumnPreset[];
}) {
  const [workflow, setWorkflow] = useState<LabWorkflow | null>(null);
  const [steps, setSteps] = useState<LabWorkflowStep[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());
  const [entries, setEntries] = useState<LabWorkflowEntry[]>([]);
  const [customColumns, setCustomColumns] = useState<LabWorkflowCustomColumn[]>([]);
  const [customValues, setCustomValues] = useState<LabWorkflowCustomValue[]>([]);
  const [detailColumns, setDetailColumns] = useState<LabWorkflowDetailColumn[]>([]);
  const [detailRows, setDetailRows] = useState<LabWorkflowDetailRow[]>([]);
  const [detailValues, setDetailValues] = useState<LabWorkflowDetailValue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("simple");
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [page, setPage] = useState(0);
  // Manage samples / Edit steps / Manage columns are editing actions, not
  // everyday ones — collapsed behind this toggle so the grid's toolbar
  // stays out of the way until the user actually wants to change setup.
  // It also locks typing into a custom column or the Detailed view's
  // columns, which are held locally (tracked in the dirty-key sets below)
  // rather than saved as they happen — an explicit Save flushes them,
  // Cancel discards them by re-fetching the last-saved state. The status
  // dots are the one exception: ticking progress is an everyday action,
  // so it works regardless of edit mode and saves immediately (see
  // handleCommitEntries) rather than waiting on Save/Cancel.
  const [editMode, setEditMode] = useState(false);
  const [dirtyValueKeys, setDirtyValueKeys] = useState<Set<string>>(new Set());
  const [dirtyDetailValueKeys, setDirtyDetailValueKeys] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    fetch(`${apiBase}/${workflowId}`)
      .then((res) => res.json())
      .then((detail) => {
        if (detail.errors?.length > 0) {
          setError(detail.errors.join(" "));
          return;
        }
        setError(null);
        setWorkflow(detail.workflow);
        setSteps(detail.steps ?? []);
        setEnrolledIds(new Set(detail.sampleIds ?? []));
        setEntries(detail.entries ?? []);
        setCustomColumns(detail.customColumns ?? []);
        setCustomValues(detail.customValues ?? []);
        setDetailColumns(detail.detailColumns ?? []);
        setDetailRows(detail.detailRows ?? []);
        setDetailValues(detail.detailValues ?? []);
      })
      .catch(() => setError("Couldn't reach the server."))
      .finally(() => setLoading(false));
  }, [apiBase, workflowId]);

  useEffect(() => {
    load();
  }, [load]);

  const enrolledSamples = useMemo(
    () =>
      allSamples
        .filter((s) => enrolledIds.has(s.id))
        .sort((a, b) => compareIdentifiers(a.primary_identifier, b.primary_identifier)),
    [allSamples, enrolledIds]
  );

  // Applies to both the Simple grid and the Detailed view below — a
  // workflow with many enrolled samples shouldn't render them all at
  // once, and toggling between the two views keeps the same page.
  const totalPages = Math.max(1, Math.ceil(enrolledSamples.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const pageSamples = enrolledSamples.slice(
    currentPage * pageSize,
    currentPage * pageSize + pageSize
  );
  const rangeStart = enrolledSamples.length === 0 ? 0 : currentPage * pageSize + 1;
  const rangeEnd = Math.min(enrolledSamples.length, currentPage * pageSize + pageSize);

  const entryCountByStepId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      counts.set(entry.step_id, (counts.get(entry.step_id) ?? 0) + 1);
    }
    return counts;
  }, [entries]);

  // Saved immediately, not held for Save/Cancel — see the editMode
  // comment above. The grid updates optimistically so ticking feels
  // instant; on a failed save, the change is rolled back by re-fetching
  // the last-saved state (same recovery handleDuplicateRow/handleDeleteRow
  // use below).
  async function handleCommitEntries(
    cells: { step_id: string; sample_id: string; status: EntryStatus }[]
  ) {
    if (cells.length === 0) return;
    setEntries((prev) => {
      let next = prev;
      for (const cell of cells) {
        next = mergeEntry(next, cell.step_id, cell.sample_id, { status: cell.status });
      }
      return next;
    });
    try {
      const res = await fetch(`${apiBase}/${workflowId}/entries`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries: cells.map(({ step_id, sample_id, status }) => ({ step_id, sample_id, status })),
        }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setError("Couldn't save that change — try again.");
      load();
    }
  }

  // Unlike the status dots (handleCommitEntries), custom columns are still
  // held locally until Save — see the editMode comment above — and
  // batched into one dirty-key update per call so a fill-handle drag
  // across many rows doesn't thrash state one row at a time.
  function handleSaveCustomValues(columnId: string, edits: { sampleId: string; value: string }[]) {
    if (edits.length === 0) return;
    setCustomValues((prev) => {
      let next = prev;
      for (const { sampleId, value } of edits) {
        const index = next.findIndex((v) => v.column_id === columnId && v.sample_id === sampleId);
        if (index === -1) {
          next = [
            ...next,
            {
              id: `pending-${columnId}-${sampleId}`,
              column_id: columnId,
              sample_id: sampleId,
              updated_at: new Date().toISOString(),
              value,
            },
          ];
        } else {
          const copy = next.slice();
          copy[index] = { ...copy[index], value };
          next = copy;
        }
      }
      return next;
    });
    setDirtyValueKeys((prev) => {
      const next = new Set(prev);
      for (const { sampleId } of edits) next.add(`${columnId}:${sampleId}`);
      return next;
    });
  }

  // Detailed view's columns — same "held locally, dirty-tracked" approach
  // as the Simple grid's custom values above, keyed by row rather than
  // sample since a sample can have more than one row (a redo).
  function handleSaveDetailValues(columnId: string, edits: { rowId: string; value: string }[]) {
    if (edits.length === 0) return;
    setDetailValues((prev) => {
      let next = prev;
      for (const { rowId, value } of edits) {
        const index = next.findIndex((v) => v.column_id === columnId && v.row_id === rowId);
        if (index === -1) {
          next = [
            ...next,
            {
              id: `pending-${columnId}-${rowId}`,
              column_id: columnId,
              row_id: rowId,
              updated_at: new Date().toISOString(),
              value,
            },
          ];
        } else {
          const copy = next.slice();
          copy[index] = { ...copy[index], value };
          next = copy;
        }
      }
      return next;
    });
    setDirtyDetailValueKeys((prev) => {
      const next = new Set(prev);
      for (const { rowId } of edits) next.add(`${columnId}:${rowId}`);
      return next;
    });
  }

  // Duplicating a row is structural (like Manage samples/steps/columns),
  // not a value edit, so it takes effect immediately rather than waiting
  // for Save. The new row is appended locally from the response instead
  // of calling load() — a full reload would overwrite every other
  // unsaved edit in entries/customValues/detailValues with the
  // last-saved server state, discarding them along with it.
  async function handleDuplicateRow(row: LabWorkflowDetailRow) {
    setError(null);
    try {
      const res = await fetch(`${apiBase}/${workflowId}/detail-rows/${row.id}/duplicate`, {
        method: "POST",
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setDetailRows((prev) => [...prev, data.row]);
      if (data.values?.length > 0) {
        setDetailValues((prev) => [...prev, ...data.values]);
      }
    } catch {
      setError("Couldn't duplicate that row — try again.");
    }
  }

  // Same reasoning as handleDuplicateRow above — removes the row (and its
  // values) from local state directly instead of calling load(), which
  // would discard any other unsaved edit in the table along with it.
  async function handleDeleteRow(row: LabWorkflowDetailRow) {
    if (
      !window.confirm("Remove this redo row? Any values entered on it are deleted too. This can't be undone.")
    ) {
      return;
    }
    setError(null);
    try {
      const res = await fetch(`${apiBase}/${workflowId}/detail-rows/${row.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      setDetailRows((prev) => prev.filter((r) => r.id !== row.id));
      setDetailValues((prev) => prev.filter((v) => v.row_id !== row.id));
      setDirtyDetailValueKeys((prev) => {
        const next = new Set(prev);
        for (const key of next) {
          if (key.endsWith(`:${row.id}`)) next.delete(key);
        }
        return next;
      });
    } catch {
      setError("Couldn't remove that row — try again.");
    }
  }

  async function handleSaveEdits() {
    setSaving(true);
    setError(null);
    try {
      const valuePatches = customValues
        .filter((v) => dirtyValueKeys.has(`${v.column_id}:${v.sample_id}`))
        .map((v) => ({ column_id: v.column_id, sample_id: v.sample_id, value: v.value }));
      const detailValuePatches = detailValues
        .filter((v) => dirtyDetailValueKeys.has(`${v.column_id}:${v.row_id}`))
        .map((v) => ({ column_id: v.column_id, row_id: v.row_id, value: v.value }));

      const requests: Promise<Response>[] = [];
      if (valuePatches.length > 0) {
        requests.push(
          fetch(`${apiBase}/${workflowId}/custom-values`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ values: valuePatches }),
          })
        );
      }
      if (detailValuePatches.length > 0) {
        requests.push(
          fetch(`${apiBase}/${workflowId}/detail-values`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ values: detailValuePatches }),
          })
        );
      }

      const results = await Promise.all(requests);
      if (results.some((r) => !r.ok)) {
        setError("Couldn't save one or more changes — try again.");
        return;
      }
      setDirtyValueKeys(new Set());
      setDirtyDetailValueKeys(new Set());
      setEditMode(false);
      load();
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setSaving(false);
    }
  }

  // All enrolled samples' rows, not just the current page — the Detailed
  // view paginates what it renders, but an export should cover the whole
  // workflow.
  function exportDetailCsv() {
    const csv = detailTableToCsv(enrolledSamples, detailRows, detailColumns, detailValues);
    const slug = workflow!.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    downloadTextFile(`specibase-${slug}-detailed.csv`, csv, "text/csv;charset=utf-8;");
  }

  function handleCancelEdits() {
    setDirtyValueKeys(new Set());
    setDirtyDetailValueKeys(new Set());
    setEditMode(false);
    load();
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-border p-6 text-sm text-muted-foreground">
        Loading...
      </div>
    );
  }

  if (error || !workflow) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
        {error ?? "Workflow not found."}
      </div>
    );
  }

  return (
    <div className="grid gap-4 rounded-lg border border-border p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{workflow.name}</h2>
            <WorkflowStatusBadge status={workflow.status} />
            <WorkflowDialog
              projectId={projectId}
              workflow={workflow}
              onSaved={load}
              onDeleted={onDeleted}
              apiBase={apiBase}
              stepPresets={stepPresets}
              trigger={
                <button
                  type="button"
                  className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                  aria-label={`Edit ${workflow.name}`}
                >
                  <Pencil className="size-4" />
                </button>
              }
            />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {enrolledSamples.length} sample{enrolledSamples.length === 1 ? "" : "s"} ·{" "}
            {steps.length} step{steps.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editMode && (
            <>
              <ManageSamplesDialog
                workflowId={workflowId}
                projectId={projectId}
                allSamples={allSamples}
                enrolledIds={enrolledIds}
                onSaved={load}
                apiBase={apiBase}
                trigger={<Button variant="outline" size="sm">Manage samples</Button>}
              />
              <StepManagerDialog
                workflowId={workflowId}
                steps={steps}
                entryCountByStepId={entryCountByStepId}
                onSaved={load}
                apiBase={apiBase}
                stepPresets={stepPresets}
                trigger={<Button variant="outline" size="sm">Edit steps</Button>}
              />
              {view === "simple" ? (
                <ManageColumnsDialog
                  workflowId={workflowId}
                  columns={customColumns}
                  onSaved={load}
                  apiBase={apiBase}
                  trigger={<Button variant="outline" size="sm">Manage columns</Button>}
                />
              ) : (
                <>
                  <ManageDetailColumnsDialog
                    workflowId={workflowId}
                    columns={detailColumns}
                    onSaved={load}
                    apiBase={apiBase}
                    presets={detailColumnPresets}
                    trigger={<Button variant="outline" size="sm">Manage detail columns</Button>}
                  />
                  <DetailImportDialog
                    workflowId={workflowId}
                    samples={enrolledSamples}
                    rows={detailRows}
                    onImported={load}
                    apiBase={apiBase}
                    trigger={<Button variant="outline" size="sm">Import CSV</Button>}
                  />
                </>
              )}
            </>
          )}
          {editMode ? (
            <>
              <Button variant="outline" size="sm" onClick={handleCancelEdits} disabled={saving}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleSaveEdits} disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setEditMode(true)}>
              Edit
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-fit overflow-hidden rounded-md border border-input">
          {(["simple", "detailed"] as ViewMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(mode)}
              className={cn(
                "px-3 py-1.5 text-sm capitalize",
                view === mode ? "bg-primary text-primary-foreground" : "hover:bg-accent"
              )}
            >
              {mode}
            </button>
          ))}
        </div>
        {view === "detailed" && (
          <Button
            variant="outline"
            size="sm"
            onClick={exportDetailCsv}
            disabled={enrolledSamples.length === 0}
          >
            Export CSV
          </Button>
        )}
      </div>

      {enrolledSamples.length === 0 ? (
        // A real call to action, not just text pointing at a button that
        // (before this) only existed once Edit mode was already on — a
        // brand-new workflow has no samples and starts outside Edit mode,
        // so that button was never actually visible yet. This one works
        // regardless of editMode, same as the dialog itself doesn't care.
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          <p>No samples enrolled yet.</p>
          <ManageSamplesDialog
            workflowId={workflowId}
            projectId={projectId}
            allSamples={allSamples}
            enrolledIds={enrolledIds}
            onSaved={load}
            apiBase={apiBase}
            trigger={<Button size="sm">Manage samples</Button>}
          />
        </div>
      ) : view === "simple" ? (
        <SimpleGrid
          steps={steps}
          samples={pageSamples}
          entries={entries}
          customColumns={customColumns}
          customValues={customValues}
          editable={editMode}
          onCommit={handleCommitEntries}
          onSaveCustomValues={handleSaveCustomValues}
        />
      ) : (
        <DetailTable
          samples={pageSamples}
          rows={detailRows}
          columns={detailColumns}
          values={detailValues}
          editable={editMode}
          onSaveDetailValues={handleSaveDetailValues}
          onDuplicateRow={handleDuplicateRow}
          onDeleteRow={handleDeleteRow}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex items-center gap-2 text-muted-foreground">
          <span>Rows per page</span>
          <select
            className="h-8 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(0);
            }}
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-3 text-muted-foreground">
          <span>
            {enrolledSamples.length === 0 ? "0 of 0" : `${rangeStart}–${rangeEnd} of ${enrolledSamples.length}`}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={currentPage === 0}
              className="rounded-md border border-input px-3 py-1 hover:bg-accent disabled:opacity-50 disabled:hover:bg-transparent"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={currentPage >= totalPages - 1}
              className="rounded-md border border-input px-3 py-1 hover:bg-accent disabled:opacity-50 disabled:hover:bg-transparent"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
