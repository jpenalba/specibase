"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";

type SpeciesInfo = {
  description: string | null;
  descriptionSource: string | null;
  imageUrl: string | null;
  imageSource: string | null;
};

// A small "i" button next to SpeciesInput that looks up this species'
// GBIF-sourced description and a representative photo, fetched lazily on
// first open (not as the species is typed) and cached server-side
// (species-info-store.ts) so reopening it, or another sample of the same
// species, doesn't refetch it. GBIF's coverage is inconsistent — most
// species have no description and/or no photo at all — so "nothing
// found" is treated as a normal result, not an error: it just shows "No
// description available" rather than leaving the dialog blank.
export function SpeciesInfoDialog({ species }: { species: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<SpeciesInfo | null>(null);
  const [error, setError] = useState(false);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next && !info && !loading) {
      setLoading(true);
      setError(false);
      fetch(`/api/gbif/species/info?name=${encodeURIComponent(species.trim())}`)
        .then((res) => res.json())
        .then((data) => setInfo(data.info ?? null))
        .catch(() => setError(true))
        .finally(() => setLoading(false));
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          aria-label={`Species info for ${species}`}
          title="Species info"
        >
          <Info className="size-4" />
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="italic">{species}</DialogTitle>
          <DialogDescription>Description and photo from GBIF, where available.</DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : error ? (
          <p className="text-sm text-destructive">Couldn&apos;t reach GBIF.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {info?.imageUrl && (
              <div className="overflow-hidden rounded-md border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element -- a
                    GBIF-hosted photo, not a local asset next/image can optimize */}
                <img src={info.imageUrl} alt={species} className="max-h-64 w-full object-cover" />
                {info.imageSource && (
                  <p className="bg-muted px-2 py-1 text-xs text-muted-foreground">{info.imageSource}</p>
                )}
              </div>
            )}
            {info?.description ? (
              <div>
                <p className="text-sm whitespace-pre-line">{info.description}</p>
                {info.descriptionSource && (
                  <p className="mt-2 text-xs text-muted-foreground">Source: {info.descriptionSource}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No description available.</p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
