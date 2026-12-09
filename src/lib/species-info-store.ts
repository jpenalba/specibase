import { getSupabase } from "./supabase";
import { matchGbifSpecies } from "./gbif";
import { fetchINaturalistPhoto } from "./inaturalist";

const TABLE = "species_info_cache";

export type SpeciesInfo = {
  // Null when matchGbifSpecies couldn't place the name at all — callers
  // use this to decide whether a "view on GBIF" link makes sense (there's
  // nothing to link to without it) versus showing "no GBIF match found".
  // Still resolved via GBIF even though the photo itself now comes from
  // iNaturalist (see fetchINaturalistPhoto) — GBIF is kept for taxonomy
  // matching and its species-page link, just not for photos anymore.
  usageKey: number | null;
  imageUrl: string | null;
  imageSource: string | null;
};

const EMPTY_INFO: SpeciesInfo = {
  usageKey: null,
  imageUrl: null,
  imageSource: null,
};

type CacheRow = {
  species_name: string;
  usage_key: number | null;
  image_url: string | null;
  image_source: string | null;
};

function rowToInfo(row: CacheRow): SpeciesInfo {
  return {
    usageKey: row.usage_key,
    imageUrl: row.image_url,
    imageSource: row.image_source,
  };
}

// Species photo (from iNaturalist) + the GBIF usageKey needed to link to
// its species page, shared across every account (see species_info_cache's
// own migration comment) and cached indefinitely once fetched — including
// the "nothing found" case, so a species with no photo and/or no GBIF
// match (most of them, for the photo at least) doesn't get re-queried on
// every single view.
export async function getSpeciesInfo(speciesName: string): Promise<SpeciesInfo> {
  const trimmed = speciesName.trim();
  if (!trimmed) return EMPTY_INFO;

  const { data: cached, error: cacheError } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("species_name", trimmed)
    .maybeSingle();
  if (cacheError) throw new Error(cacheError.message);
  if (cached) return rowToInfo(cached as CacheRow);

  return fetchAndCache(trimmed);
}

async function fetchAndCache(speciesName: string): Promise<SpeciesInfo> {
  const [matchResult, photoResult] = await Promise.allSettled([
    matchGbifSpecies(speciesName),
    fetchINaturalistPhoto(speciesName),
  ]);

  // Only skip caching when *both* calls failed outright (network down,
  // a service erroring) — as opposed to either one succeeding with a
  // genuine "nothing found" null. A full outage shouldn't get
  // permanently remembered as "no match, no photo", which would block a
  // later retry once things are back up; one real answer from either
  // source is enough to treat this as a real, cacheable result, even if
  // the other side happened to fail at the same moment.
  if (matchResult.status === "rejected" && photoResult.status === "rejected") {
    return EMPTY_INFO;
  }

  const match = matchResult.status === "fulfilled" ? matchResult.value : null;
  const photo = photoResult.status === "fulfilled" ? photoResult.value : null;

  const info: SpeciesInfo = {
    usageKey: match?.usageKey ?? null,
    imageUrl: photo?.url ?? null,
    imageSource: photo?.source ?? null,
  };

  const { error } = await getSupabase().from(TABLE).upsert(
    {
      species_name: speciesName,
      usage_key: info.usageKey,
      image_url: info.imageUrl,
      image_source: info.imageSource,
    },
    { onConflict: "species_name" }
  );
  // A failed cache write still returns the info that was actually
  // fetched — just means the next lookup fetches it again too.
  if (error) return info;
  return info;
}
