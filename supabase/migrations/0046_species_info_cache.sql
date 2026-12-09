-- Caches GBIF-sourced species descriptions/photos (see
-- src/lib/species-info-store.ts) — shared across every account rather
-- than owner-scoped, since the same species' GBIF profile is identical
-- no matter who's looking it up (gbif_species_layers is the same kind of
-- shared, non-owner-scoped GBIF cache for the same reason). Keyed by the
-- species name string as entered on a sample (trimmed), not a GBIF key,
-- since that's the only thing every caller already has without an extra
-- round trip to resolve one first.
create table if not exists species_info_cache (
  species_name text primary key,
  -- Null when GBIF's own name match (see matchGbifSpecies) came back
  -- empty — an unmatched species still gets cached as "nothing found"
  -- so a repeat lookup doesn't keep hitting GBIF for it.
  usage_key integer,
  description text,
  description_source text,
  image_url text,
  image_source text,
  fetched_at timestamptz not null default now()
);

alter table species_info_cache enable row level security;
