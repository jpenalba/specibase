-- The species-info popover no longer shows a description (most species
-- have none via GBIF's descriptions endpoint — it just links out to the
-- species' GBIF page instead), so these columns are now unused.
alter table species_info_cache drop column if exists description;
alter table species_info_cache drop column if exists description_source;
