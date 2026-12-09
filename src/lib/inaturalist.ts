// iNaturalist's own community-curated "default photo" per taxon — one
// deliberately chosen representative image, rather than GBIF's raw
// occurrence-record photo dump (which can just as easily be a specimen
// label, a jar, or a habitat shot as the organism itself). This is the
// species-info popover's only photo source; GBIF is still used for
// taxonomy matching and its own species-page link (see gbif.ts's
// matchGbifSpecies), just not for photos anymore.
//
// This sandbox's network egress blocks external hosts broadly (see
// gbif.ts's own note on the same limitation), so this couldn't be
// verified against a live response while building — written against
// iNaturalist's documented API shape
// (https://api.inaturalist.org/v1/docs/#!/Taxa/get_taxa). Worth a smoke
// test once deployed somewhere with normal internet access.
export type INaturalistPhoto = { url: string; source: string | null };

export async function fetchINaturalistPhoto(speciesName: string): Promise<INaturalistPhoto | null> {
  const trimmed = speciesName.trim();
  if (!trimmed) return null;

  const url = `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(trimmed)}&rank=species`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`iNaturalist taxa search failed (${res.status})`);
  }
  const data: unknown = await res.json();
  const results = Array.isArray((data as Record<string, unknown>)?.results)
    ? (data as { results: unknown[] }).results.filter(
        (r): r is Record<string, unknown> => typeof r === "object" && r !== null
      )
    : [];

  // The search is fuzzy (iNaturalist also matches on common names, not
  // just scientific ones), so only an exact scientific-name match is
  // trusted here — a loose first result would risk attaching a
  // different, related species' photo, the same class of problem this
  // switch away from GBIF's photo dump was meant to fix.
  const match = results.find(
    (r) => typeof r.name === "string" && r.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (!match) return null;

  const photo = match.default_photo;
  if (!photo || typeof photo !== "object") return null;
  const photoRecord = photo as Record<string, unknown>;
  const photoUrl =
    (typeof photoRecord.medium_url === "string" ? photoRecord.medium_url : null) ??
    (typeof photoRecord.url === "string" ? photoRecord.url : null);
  if (!photoUrl) return null;

  return {
    url: photoUrl,
    source: typeof photoRecord.attribution === "string" ? photoRecord.attribution : null,
  };
}
