-- Run this once in the Supabase SQL Editor.
-- Lets a project use an uploaded photo as its logo instead of one of the
-- built-in category icons (see src/components/projects/focal-group-icon.tsx).
-- Null (the default) keeps the existing logo/focal_group auto-match
-- behavior; a non-null value here takes precedence over both.
alter table projects add column if not exists logo_image_url text;
