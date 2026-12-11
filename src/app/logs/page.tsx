"use client";

import { useCallback, useEffect, useState } from "react";
import { ActivityLogEntry } from "@/lib/activity-log";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Groups entries by local calendar day — "23 September 2026" — so a long
// history reads as a scannable list of days rather than one flat feed.
function dayHeading(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function dayKey(iso: string): string {
  return new Date(iso).toDateString();
}

function timeOfDay(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function LogsPage() {
  const [entries, setEntries] = useState<ActivityLogEntry[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingToggle, setSavingToggle] = useState(false);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
  // Batch undo — a separate selection from the per-row Undo button, same
  // idea as sample-table.tsx's own bulk-delete selection.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkUndoing, setBulkUndoing] = useState(false);

  function undoable(entry: ActivityLogEntry): boolean {
    return !entry.undone_at && !!entry.undo_data;
  }

  // Not called with loading reset to true on every refetch (e.g. after an
  // undo) — only the very first load, which `loading`'s initial state
  // already covers, needs the "Loading..." placeholder.
  const load = useCallback(() => {
    fetch("/api/activity-log")
      .then((res) => res.json())
      .then((data) => {
        if (data.errors?.length > 0) {
          setError(data.errors.join(" "));
        } else {
          setError(null);
          const nextEntries: ActivityLogEntry[] = data.entries ?? [];
          setEntries(nextEntries);
          setEnabled(data.enabled ?? true);
          // Drop anything from the selection that's no longer undoable
          // (already undone elsewhere, or gone) rather than leaving a
          // stale id selected with nothing left to act on.
          const stillUndoable = new Set(
            nextEntries.filter(undoable).map((e) => e.id)
          );
          setSelectedIds((prev) => {
            const next = new Set([...prev].filter((id) => stillUndoable.has(id)));
            return next.size === prev.size ? prev : next;
          });
        }
      })
      .catch(() => setError("Couldn't reach the server."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleEnabled() {
    const next = !enabled;
    setEnabled(next);
    setSavingToggle(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ log_enabled: next }),
      });
      if (!res.ok) setEnabled(!next);
    } catch {
      setEnabled(!next);
    } finally {
      setSavingToggle(false);
    }
  }

  // Shared by the per-row Undo button and bulk undo below — just the raw
  // request, so each caller can own its own loading/error UI around it.
  async function requestUndo(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      const res = await fetch(`/api/activity-log/${id}/undo`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.errors?.join(" ") ?? "Couldn't undo this." };
      return { ok: true };
    } catch {
      return { ok: false, error: "Couldn't reach the server." };
    }
  }

  async function undo(entry: ActivityLogEntry) {
    setUndoingId(entry.id);
    setUndoError(null);
    const result = await requestUndo(entry.id);
    if (!result.ok) {
      setUndoError(result.error);
    } else {
      load();
    }
    setUndoingId(null);
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Sequential rather than parallel — same reasoning as sample-table.tsx's
  // handleBulkDelete: keeps the failure set precise (each request's own
  // success/failure, not a race), and these are rare, deliberate actions
  // rather than something that needs to be fast.
  async function undoSelected() {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkUndoing(true);
    setUndoError(null);
    const failedIds = new Set<string>();
    const errors = new Set<string>();
    for (const id of ids) {
      const result = await requestUndo(id);
      if (!result.ok) {
        failedIds.add(id);
        errors.add(result.error);
      }
    }
    setSelectedIds(failedIds);
    setBulkUndoing(false);
    load();
    if (failedIds.size > 0) {
      setUndoError(
        `Couldn't undo ${failedIds.size} of ${ids.length} selected (${[...errors].join(" ")}). They're still selected — try again.`
      );
    }
  }

  const groups: { key: string; heading: string; entries: ActivityLogEntry[] }[] = [];
  for (const entry of entries) {
    const key = dayKey(entry.created_at);
    const last = groups[groups.length - 1];
    if (last?.key === key) {
      last.entries.push(entry);
    } else {
      groups.push({ key, heading: dayHeading(entry.created_at), entries: [entry] });
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl flex flex-col gap-6 p-6 sm:p-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Logs</h1>
          <p className="text-sm text-muted-foreground">
            A running record of your own changes in Specibase — samples added or edited, projects
            created, and so on, across your private data and every project you&apos;re on. Recent
            deletes and imports can be undone below. A project&apos;s own Logs tab shows that
            project&apos;s shared slice of this to everyone on it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="logging-enabled"
            checked={enabled}
            onCheckedChange={toggleEnabled}
            disabled={savingToggle}
          />
          <Label htmlFor="logging-enabled">Log my changes</Label>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          Couldn&apos;t load logs: {error}. If you haven&apos;t already, run{" "}
          <code className="rounded bg-black/10 px-1">supabase/migrations/0024_activity_log.sql</code>{" "}
          and{" "}
          <code className="rounded bg-black/10 px-1">supabase/migrations/0025_undo.sql</code> in the
          Supabase SQL Editor.
        </div>
      )}

      {undoError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {undoError}
        </div>
      )}

      {!enabled && !error && (
        <div className="rounded-md border border-border bg-muted p-3 text-sm text-muted-foreground">
          Logging is turned off for your account — new changes won&apos;t be recorded until you
          turn it back on.
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between rounded-md border border-border bg-muted/50 px-3 py-2 text-sm">
          <span className="text-muted-foreground">{selectedIds.size} selected</span>
          <Button variant="outline" size="sm" onClick={undoSelected} disabled={bulkUndoing}>
            {bulkUndoing ? "Undoing..." : `Undo selected (${selectedIds.size})`}
          </Button>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : groups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          Nothing logged yet.
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <div key={group.key} className="flex flex-col gap-2">
              <h2 className="text-sm font-medium text-muted-foreground">{group.heading}</h2>
              <div className="rounded-lg border border-border">
                {group.entries.map((entry, i) => (
                  <div
                    key={entry.id}
                    className={cn(
                      "flex items-center justify-between gap-4 p-3 text-sm",
                      i > 0 && "border-t border-border"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      {undoable(entry) ? (
                        <Checkbox
                          aria-label={`Select "${entry.summary}" for batch undo`}
                          checked={selectedIds.has(entry.id)}
                          onCheckedChange={() => toggleSelected(entry.id)}
                          disabled={bulkUndoing || undoingId === entry.id}
                        />
                      ) : (
                        <span className="size-4 shrink-0" />
                      )}
                      <span className={cn(entry.undone_at && "text-muted-foreground line-through")}>
                        {entry.performed_by && (
                          <span className="font-medium">{entry.performed_by}: </span>
                        )}
                        {entry.summary}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      {entry.undone_at ? (
                        <span className="text-xs text-muted-foreground">Undone</span>
                      ) : (
                        entry.undo_data && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 px-2 text-xs"
                            disabled={undoingId === entry.id || bulkUndoing}
                            onClick={() => undo(entry)}
                          >
                            {undoingId === entry.id ? "Undoing..." : "Undo"}
                          </Button>
                        )
                      )}
                      <span className="font-mono text-xs text-muted-foreground">
                        {timeOfDay(entry.created_at)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
