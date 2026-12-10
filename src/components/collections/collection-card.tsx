"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, DatabaseZap } from "lucide-react";
import { Collection } from "@/lib/collections-store";
import { COLLECTION_TYPE_LABELS } from "@/lib/collection-types";
import { parseCollaborators } from "@/lib/collaborators";
import { formatDateDisplay } from "@/lib/date-format";
import { CollectionIcon } from "./collection-icon";
import { CollectionDialog } from "./collection-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

function Field({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm">{value}</dd>
    </div>
  );
}

export function CollectionCard({
  collection,
  sampleCount,
  onSaved,
}: {
  collection: Collection;
  sampleCount: number;
  onSaved: () => void;
}) {
  const contacts = parseCollaborators(collection.contacts);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);

  async function handleImport() {
    if (
      !window.confirm(
        `Add all ${sampleCount} sample(s) from "${collection.name}" to the main database? This collection's own record is kept either way.`
      )
    ) {
      return;
    }
    setImporting(true);
    setImportMessage(null);
    try {
      const res = await fetch(`/api/collections/${collection.id}/import-to-database`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setImportMessage(data.errors?.join(" ") ?? "Couldn't add these samples to the main database.");
        return;
      }
      if (data.duplicateIds?.length > 0) {
        setImportMessage(
          `Nothing added — these Sample IDs already exist in the main database: ${data.duplicateIds.join(", ")}`
        );
      } else {
        const inserted = data.inserted?.length ?? 0;
        const skipped = data.skipped?.length ?? 0;
        setImportMessage(
          `Added ${inserted} sample${inserted === 1 ? "" : "s"} to the main database.` +
            (skipped > 0 ? ` ${skipped} row(s) were skipped — see console for details.` : "")
        );
        if (skipped > 0) console.warn("Collection import skipped rows:", data.skipped);
      }
    } catch {
      setImportMessage("Couldn't reach the server.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card className="p-4 sm:p-5">
      {/* Stacked below `sm` (not enough width for a left/right split —
          the icon+details block and the type-badge/actions block both go
          full-width instead), a row above it. Mirrors project-card.tsx's
          own layout. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <div className="flex min-w-0 gap-3 sm:flex-1">
          <CollectionIcon />
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">
              <Link href={`/collections/${collection.id}/samples`} className="hover:underline">
                {collection.name}
              </Link>
            </h3>
            {collection.description && (
              <p className="text-sm text-muted-foreground">{collection.description}</p>
            )}
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              <Field label="Date added" value={formatDateDisplay(collection.date_added)} />
              <Field label="Focal species/group" value={collection.focal_group} />
              <Field label="Collection location" value={collection.location} />
              {contacts.length > 0 && (
                <div className="col-span-2 min-w-0 sm:col-span-3">
                  <dt className="text-xs font-medium text-muted-foreground">Relevant contact(s)</dt>
                  <dd className="flex flex-wrap gap-1 pt-1">
                    {contacts.map((name) => (
                      <span
                        key={name}
                        className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground"
                      >
                        {name}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
        <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
          <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">
            {COLLECTION_TYPE_LABELS[collection.collection_type]}
          </span>
          <div className="flex flex-col items-end gap-2">
            {importMessage && (
              <p className="max-w-xs text-right text-xs text-muted-foreground">{importMessage}</p>
            )}
            <div className="flex items-center gap-2">
              <p className="whitespace-nowrap text-xs text-muted-foreground">
                {sampleCount} sample{sampleCount === 1 ? "" : "s"}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={handleImport}
                disabled={importing || sampleCount === 0}
                title="Copy this collection's samples into the main database"
              >
                <DatabaseZap className="size-4" />
                {importing ? "Adding..." : "Add to main database"}
              </Button>
              <CollectionDialog
                collection={collection}
                onSaved={onSaved}
                trigger={
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                    aria-label={`Edit ${collection.name}`}
                  >
                    <Pencil className="size-4" />
                  </button>
                }
              />
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
