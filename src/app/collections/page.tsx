"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Collection, CollectionSampleRef } from "@/lib/collections-store";
import { CollectionDialog } from "@/components/collections/collection-dialog";
import { CollectionCard } from "@/components/collections/collection-card";
import { Button } from "@/components/ui/button";

type SortKey = "date_added" | "focal_group";

const SORT_LABELS: Record<SortKey, string> = {
  date_added: "Date added",
  focal_group: "Focal species/group",
};

// Collections missing the sorted-on field always sink to the end rather
// than clumping at the top — same reasoning as the Projects list's own
// compareBy (src/app/projects/page.tsx).
function compareBy(key: SortKey, a: Collection, b: Collection): number {
  const av = (key === "date_added" ? a.date_added : a.focal_group)?.trim() || null;
  const bv = (key === "date_added" ? b.date_added : b.focal_group)?.trim() || null;
  if (!av && !bv) return 0;
  if (!av) return 1;
  if (!bv) return -1;
  return av.localeCompare(bv, undefined, { sensitivity: "base", numeric: true });
}

export default function CollectionsPage() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [sortKey, setSortKey] = useState<SortKey>("date_added");
  const [sampleRefs, setSampleRefs] = useState<CollectionSampleRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Not called with loading reset to true on every refetch (e.g. after
  // adding a collection) — only the very first load, which `loading`'s
  // initial state already covers, needs the "Loading..." placeholder.
  const load = useCallback(() => {
    fetch("/api/collections")
      .then((res) => res.json())
      .then((data) => {
        if (data.errors?.length > 0) {
          setError(data.errors.join(" "));
        } else {
          setError(null);
          setCollections(data.collections ?? []);
          setSampleRefs(data.sampleRefs ?? []);
        }
      })
      .catch(() => setError("Couldn't reach the server."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sortedCollections = useMemo(
    () => [...collections].sort((a, b) => compareBy(sortKey, a, b)),
    [collections, sortKey]
  );

  return (
    <div className="mx-auto w-full max-w-6xl flex flex-col gap-6 p-6 sm:p-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Collections</h1>
          <p className="text-sm text-muted-foreground">
            External sample sets worth tracking — field, museum, or
            collaborator collections, or anything else — each shown as its
            own layer on the database map, and one click away from joining
            the main database.
          </p>
        </div>
        <CollectionDialog onSaved={load} trigger={<Button>Create new collection</Button>} />
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          Couldn&apos;t load collections: {error}. If you haven&apos;t already, run{" "}
          <code className="rounded bg-black/10 px-1">supabase/migrations/0004_collections.sql</code>{" "}
          in the Supabase SQL Editor.
        </div>
      )}

      {!loading && collections.length > 0 && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <label htmlFor="collection-sort">Sort by</label>
          <select
            id="collection-sort"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="h-8 rounded-md border border-input bg-transparent px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : collections.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          No collections yet. Add one to get started.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {sortedCollections.map((collection) => {
            const sampleCount = sampleRefs.filter(
              (r) => r.collection_id === collection.id
            ).length;
            return (
              <CollectionCard
                key={collection.id}
                collection={collection}
                sampleCount={sampleCount}
                onSaved={load}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
