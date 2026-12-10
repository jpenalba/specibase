"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Protocol } from "@/lib/protocols-store";
import { PROTOCOL_TYPE_LABELS } from "@/lib/protocol-types";
import { ProtocolDialog } from "@/components/protocols/protocol-dialog";
import { ProtocolRow } from "@/components/protocols/protocol-row";
import { Button } from "@/components/ui/button";

type SortKey = "date_added" | "protocol_type";

const SORT_LABELS: Record<SortKey, string> = {
  date_added: "Date added",
  protocol_type: "Type",
};

// Both fields are always set (date_added defaults on creation,
// protocol_type is required), unlike Projects/Collections' own
// compareBy — so there's no "missing field sinks to the end" case here.
function compareBy(key: SortKey, a: Protocol, b: Protocol): number {
  const av = key === "date_added" ? a.date_added : PROTOCOL_TYPE_LABELS[a.protocol_type];
  const bv = key === "date_added" ? b.date_added : PROTOCOL_TYPE_LABELS[b.protocol_type];
  return av.localeCompare(bv, undefined, { sensitivity: "base", numeric: true });
}

export default function ProtocolsPage() {
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [sortKey, setSortKey] = useState<SortKey>("date_added");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Not called with loading reset to true on every refetch (e.g. after
  // adding a protocol) — only the very first load, which `loading`'s
  // initial state already covers, needs the "Loading..." placeholder.
  const load = useCallback(() => {
    fetch("/api/protocols")
      .then((res) => res.json())
      .then((data) => {
        if (data.errors?.length > 0) {
          setError(data.errors.join(" "));
        } else {
          setError(null);
          setProtocols(data.protocols ?? []);
        }
      })
      .catch(() => setError("Couldn't reach the server."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function handleDeleted(id: string) {
    setProtocols((prev) => prev.filter((p) => p.id !== id));
  }

  const sortedProtocols = useMemo(
    () => [...protocols].sort((a, b) => compareBy(sortKey, a, b)),
    [protocols, sortKey]
  );

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6 sm:p-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Protocols</h1>
          <p className="text-sm text-muted-foreground">
            Field, lab, bioinformatic, and other protocols — uploaded as a
            ready-made PDF, or built directly in Specibase.
          </p>
        </div>
        <ProtocolDialog onSaved={load} trigger={<Button>Add protocol</Button>} />
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          Couldn&apos;t load protocols: {error}. If you haven&apos;t already, run{" "}
          <code className="rounded bg-black/10 px-1">supabase/migrations/0021_protocols.sql</code>{" "}
          in the Supabase SQL Editor.
        </div>
      )}

      {!loading && protocols.length > 0 && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <label htmlFor="protocol-sort">Sort by</label>
          <select
            id="protocol-sort"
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
      ) : protocols.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          No protocols yet. Add one to get started.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {sortedProtocols.map((protocol) => (
            <ProtocolRow
              key={protocol.id}
              protocol={protocol}
              onSaved={load}
              onDeleted={() => handleDeleted(protocol.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
