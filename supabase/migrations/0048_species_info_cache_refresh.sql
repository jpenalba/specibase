-- The species-info popover's photo source changed from GBIF's
-- occurrence/media photos to iNaturalist's own curated default_photo
-- (see src/lib/inaturalist.ts) — clearing the cache forces every
-- species to be looked up fresh under the new source, rather than
-- keep serving a stale GBIF-sourced photo (cached under the old logic)
-- forever.
truncate table species_info_cache;
