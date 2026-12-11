-- Run this once in the Supabase SQL Editor.
-- "Last edited" on each project card (see project-card.tsx) needs a real
-- timestamp to show — projects had no updated_at column at all until now.
-- Existing rows get now() as their best-available value (the real edit
-- history from before this column existed isn't recoverable); every future
-- edit sets it explicitly in updateProject, the same app-level "set it in
-- code, not a trigger" convention every other *_at column in this app
-- already uses (see e.g. project_lab_notes_blocks.updated_at).
alter table projects add column if not exists updated_at timestamptz not null default now();
