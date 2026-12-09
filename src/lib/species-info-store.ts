import { getSupabase } from "./supabase";
import { matchGbifSpecies, fetchSpeciesDescription, fetchSpeciesImage } from "./gbif";

const TABLE = "species_info_cache";

export type SpeciesInfo = {
  description: string | null;
  descriptionSource: string | null;
  imageUrl: string | null;
  imageSource: string | null;
};

const EMPTY_INFO: SpeciesInfo = {
  description: null,
  descriptionSource: null,
  imageUrl: null,
  imageSource: null,
};

type CacheRow = {
  species_name: string;
  usage_key: number | null;
  description: string | null;
  description_source: string | null;
  image_url: string | null;
  image_source: string | null;
};

function rowToInfo(row: CacheRow): SpeciesInfo {
  return {
    description: row.description,
    descriptionSource: row.description_source,
    imageUrl: row.image_url,
    imageSource: row.image_source,
  };
}

// Species description/photo, shared across every account (see
// species_info_cache's own migration comment) and cached indefinitely
// once fetched — including the "GBIF had nothing" case, so a species
// with no description/photo (most of them) doesn't get re-queried on
// every single view. Never throws its way out to the caller: a failed
// GBIF call just means this particular lookup doesn't get cached and
// the caller sees the same "nothing found" result as a genuine miss.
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

  const fetched = await fetchAndCache(trimmed);
  return fetched;
}

async function fetchAndCache(speciesName: string): Promise<SpeciesInfo> {
  let info: SpeciesInfo = EMPTY_INFO;
  let usageKey: number | null = null;
  try {
    const match = await matchGbifSpecies(speciesName);
    if (match) {
      usageKey = match.usageKey;
      const [description, image] = await Promise.all([
        fetchSpeciesDescription(match.usageKey).catch(() => null),
        fetchSpeciesImage(match.usageKey).catch(() => null),
      ]);
      info = {
        description: description?.text ?? null,
        descriptionSource: description?.source ?? null,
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
      usage_key: usageKey,
      description: info.description,
      description_source: info.descriptionSource,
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
