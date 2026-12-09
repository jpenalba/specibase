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
  usageKey: number | null;
  imageUrl: string | null;
  imageSource: string | null;
};

// A small "i" button next to a species cell that looks up a
// representative photo from iNaturalist (see fetchINaturalistPhoto in
// inaturalist.ts), fetched lazily on first open (not as the species is
// typed) and cached server-side (species-info-store.ts) so reopening
// it, or another sample of the same species, doesn't refetch it. No
// description here — GBIF's own species-description endpoint has almost
// nothing for most species, so rather than show "No description
// available" on nearly every single species, this just links out to
// that species' own GBIF page instead (GBIF is still used for taxonomy
// matching), where one might actually exist. iNaturalist's photo
// coverage is also inconsistent (plenty of species have none) — that's
// an expected, normal outcome here, not an error.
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
          <DialogDescription>Photo from iNaturalist, where available.</DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : error ? (
          <p className="text-sm text-destructive">Couldn&apos;t load species info.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {info?.imageUrl ? (
              <div className="overflow-hidden rounded-md border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element -- an
                    iNaturalist-hosted photo, not a local asset next/image can optimize */}
                <img src={info.imageUrl} alt={species} className="max-h-64 w-full object-cover" />
                {info.imageSource && (
                  <p className="bg-muted px-2 py-1 text-xs text-muted-foreground">{info.imageSource}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No photo available.</p>
            )}
            {info?.usageKey ? (
              <a
                href={`https://www.gbif.org/species/${info.usageKey}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-primary underline"
              >
                View on GBIF
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">No match found on GBIF.</p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
