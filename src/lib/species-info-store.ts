import { getSupabase } from "./supabase";
import { matchGbifSpecies, fetchSpeciesImage } from "./gbif";

const TABLE = "species_info_cache";

export type SpeciesInfo = {
  // Null when matchGbifSpecies couldn't place the name at all — callers
  // use this to decide whether a "view on GBIF" link makes sense (there's
  // nothing to link to without it) versus showing "no GBIF match found".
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

// Species photo (+ the GBIF usageKey needed to link to its species page),
// shared across every account (see species_info_cache's own migration
// comment) and cached indefinitely once fetched — including the "GBIF
// had nothing" case, so a species with no photo (most of them) doesn't
// get re-queried on every single view. Never throws its way out to the
// caller: a failed GBIF call just means this particular lookup doesn't
// get cached and the caller sees the same "nothing found" result as a
// genuine miss.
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
  let info: SpeciesInfo = EMPTY_INFO;
  try {
    const match = await matchGbifSpecies(speciesName);
    if (match) {
      const image = await fetchSpeciesImage(match.usageKey).catch(() => null);
      info = {
        usageKey: match.usageKey,
        imageUrl: image?.url ?? null,
        imageSource: image?.source ?? null,
      };
    }
  } catch {
    // GBIF unreachable or the name didn't match — cache nothing at all
    // (not even the "not found" row) so a later retry can succeed once
    // GBIF's reachable again, rather than being stuck on a cached blank.
    return EMPTY_INFO;
  }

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
