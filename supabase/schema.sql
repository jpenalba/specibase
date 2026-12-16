-- Run this once in the Supabase SQL Editor (Project > SQL Editor > New query)
-- for a brand new project. If you already ran an earlier version of this
-- file, use supabase/migrations/0001_optional_location_and_projects.sql
-- instead, which updates an existing `samples` table in place.
--
-- Matches the field set in src/lib/fields.ts. When a new optional field is
-- added there, add the matching column here too.

create extension if not exists pgcrypto;

-- One row per Supabase Auth user — auth.users holds credentials and is
-- never touched directly; this is the public-schema mirror everything
-- else will join against as the auth build progresses (see
-- AUTH_AND_PERMISSIONS_PLAN.md). No account_type: every account is the
-- same kind of account, with a private Database/Collections/Protocols
-- and whatever projects it owns or has been added to.
create table if not exists profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text,
  log_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  -- Set only once a password has actually been saved via /reset-password
  -- (see 0039_profile_registered_at.sql) — the authoritative "has this
  -- account actually finished registering" signal used to decide whether
  -- an invite can be re-sent (src/lib/account-invites.ts), since
  -- Supabase's own email_confirmed_at flips true the moment an invite
  -- link is merely clicked, before a password is ever set.
  registered_at timestamptz,

  -- Editable profile fields — see the account dropdown's Profile section
  -- (supabase/migrations/0033_profile_fields.sql). display_name above is
  -- unused for now; the app computes a display name from these instead
  -- once any of them are set.
  title text check (title is null or title in ('Dr.', 'Prof', 'Ph.D.')),
  last_name text,
  first_name text,
  institution text,
  department text,
  position text,
  lab_group text,
  -- A public Storage URL (see the `avatars` bucket below) — no separate
  -- filename tracking needed, unlike protocols' PDFs, since nothing else
  -- ever needs to reconstruct the path.
  avatar_url text,
  -- Chosen at account setup or filled in later; nullable, so an account
  -- without one just signs in with email. Case-insensitive uniqueness is
  -- the index below, not a column constraint (Postgres can't express
  -- "unique on lower(x)" as one).
  username text
);

create unique index if not exists profiles_username_unique_idx on profiles (lower(username));

-- Auto-creates a profile row the moment a new auth.users row appears.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- A personal address book: people this account often shares projects and
-- collections with, surfaced as a quick-pick in the Members dialogs
-- instead of retyping the same email/username every time. See
-- supabase/migrations/0045_collaborators.sql. Directional and manually
-- maintained — has no effect on any project's or collection's actual
-- membership, and vice versa.
create table if not exists collaborators (
  user_id uuid not null references profiles (id) on delete cascade,
  collaborator_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, collaborator_id),
  constraint collaborators_not_self check (user_id <> collaborator_id)
);

create index if not exists collaborators_collaborator_id_idx on collaborators (collaborator_id);

create table if not exists samples (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  -- Personal data scoping (see supabase/migrations/0032_owner_scoping.sql)
  -- — every sample belongs to exactly one account's own private Database.
  owner_id uuid not null references profiles (id),

  -- required
  primary_identifier text not null,
  species text not null,

  -- location: all three independently optional (see validation.ts) —
  -- latitude/longitude must be given together or not at all, enforced
  -- below by samples_coords_paired.
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  locality text,

  -- optional
  -- Auto-filled from a GBIF species/match lookup when species resolves
  -- there (see src/lib/gbif.ts); left blank for anything GBIF can't place.
  -- "order"/"class" avoided as bare names since order is a reserved word.
  subspecies text,
  genus text,
  family text,
  taxon_order text,
  taxon_class text,
  collection_date date,
  -- Null means collection_date (if set at all) is a real, fully-known
  -- date — see 0051_collection_date_precision.sql.
  collection_date_precision text
    check (collection_date_precision is null or collection_date_precision in ('day', 'month', 'year')),
  country text,
  specimen_age text check (specimen_age is null or specimen_age in ('Modern', 'Historical')),
  sex text check (sex is null or sex in ('Male', 'Female', 'Unknown')),
  museum_voucher text,
  institution text,
  field_number text,
  secondary_number text,
  collector text,
  tissue_type text,
  preservation_method text,
  storage_location text,
  repository_accession text,
  notes text,

  -- Soft-delete — see supabase/migrations/0025_undo.sql for why (a real
  -- delete cascades into a lot of workflow history). Null means live;
  -- filtered out of every normal read.
  deleted_at timestamptz,

  -- Latitude and longitude must either both be given or both left blank —
  -- locality is independently optional too (see validation.ts; there's no
  -- DB-level "at least one of coordinates or locality" requirement).
  constraint samples_coords_paired check ((latitude is null) = (longitude is null))
);

-- Sample IDs only need to be unique within one account's own database,
-- not globally — same idea collection_samples uses below for an external
-- collection's own accession numbers. Partial (deleted_at is null) rather
-- than a plain unique constraint so a soft-deleted sample's ID is free to
-- reuse right away — see supabase/migrations/0042_samples_cleanup.sql.
create unique index if not exists samples_owner_id_primary_identifier_active_idx
  on samples (owner_id, primary_identifier)
  where deleted_at is null;

-- Fully user-nameable "Other: specify" fields on samples — see
-- supabase/migrations/0028_sample_custom_columns.sql. Always scoped to the
-- account that defined them (see 0032_owner_scoping.sql), same as samples
-- themselves. Optionally also scoped to the project it was created from
-- (see 0041_sample_custom_columns_project_scope.sql) — project_id null
-- means it was created from the plain Database page and shows up on
-- every project that account has, same as before that migration; set
-- means it's specific to that one project, but still shows up on the
-- Database page too (which lists an account's columns with no project
-- filter at all).
create table if not exists sample_custom_columns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  owner_id uuid not null references profiles (id),
  project_id uuid references projects (id) on delete cascade,

  position integer not null,
  label text not null
);

create table if not exists sample_custom_values (
  id uuid primary key default gen_random_uuid(),
  column_id uuid not null references sample_custom_columns (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  updated_at timestamptz not null default now(),

  value text,

  unique (column_id, sample_id)
);

create index if not exists sample_custom_values_sample_id_idx on sample_custom_values (sample_id);
create index if not exists sample_custom_columns_project_id_idx on sample_custom_columns (project_id);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  -- Not globally unique — see project_members below. Two different
  -- accounts' projects are private from each other by default, so two
  -- strangers both calling a project "Pilot study" is normal; uniqueness
  -- is enforced app-side instead, scoped to what the creator can see.
  name text not null,
  created_at timestamptz not null default now(),
  -- Set explicitly on every edit by updateProject — see
  -- 0049_projects_updated_at.sql.
  updated_at timestamptz not null default now(),

  description text,
  start_date date,
  focal_group text,
  focal_region text,
  -- An explicit icon choice (one of the categories in
  -- src/lib/focal-group.ts); null means auto-match against focal_group.
  logo text,
  -- An uploaded photo, used in place of either logo above when set — see
  -- 0050_projects_logo_image_url.sql.
  logo_image_url text,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  -- Free-form markdown shown in the project's Info tab; null means
  -- nothing's been written yet for that section.
  background text,
  notes text,

  -- Samples-tab map styling — see supabase/migrations/0016_project_marker_styles.sql
  -- and 0018_more_marker_shapes.sql/0019_drop_cross_shape.sql.
  marker_style_field text,
  marker_color text,
  marker_shape text check (marker_shape in ('circle', 'square', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star')),
  -- Whether the map hides samples with no value for marker_style_field
  -- instead of always showing them — see 0029_marker_hide_no_value.sql.
  marker_hide_no_value boolean not null default false,

  -- Whether this project keeps an activity log at all — an Owner-only
  -- switch (see AUTH_AND_PERMISSIONS_PLAN.md phase 4 and
  -- 0038_per_user_project_activity_log.sql). Does not affect whether an
  -- action is recorded at all, only whether it's tagged into this
  -- project's own Logs view — see src/lib/activity-log.ts.
  log_enabled boolean not null default true
);

-- Phase 3 of AUTH_AND_PERMISSIONS_PLAN.md: every project gets a membership
-- list (Viewer/Editor/Owner) — see supabase/migrations/0036_project_members.sql.
-- A project is visible only to its members; creating one auto-adds the
-- creator as an Owner (src/lib/projects-store.ts).
create table if not exists project_members (
  project_id uuid not null references projects (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor', 'owner')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index if not exists project_members_user_id_idx on project_members (user_id);

create table if not exists sample_projects (
  sample_id uuid not null references samples (id) on delete cascade,
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sample_id, project_id)
);

-- External collections (a museum's, a collaborator's) — useful to track
-- but not part of the main database, so their samples live in their own
-- table entirely rather than in `samples`.
create table if not exists collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  -- Personal data scoping, same as samples above (see
  -- supabase/migrations/0032_owner_scoping.sql).
  owner_id uuid not null references profiles (id),

  description text,
  date_added date not null default current_date,
  focal_group text,
  location text,
  contacts text,
  -- Groups this collection into a folder on the database map's layer
  -- panel — see supabase/migrations/0017_collection_types.sql.
  collection_type text not null default 'other'
    check (collection_type in ('field', 'museum', 'collaborator', 'other')),
  unique (owner_id, name)
);

-- Lets a collection be shared with other accounts — see
-- supabase/migrations/0044_collection_members.sql. owner_id above stays as
-- creator metadata (it still backs the uniqueness constraint), but
-- authorization now goes through this table via requireCollectionRole,
-- not a hard owner_id match.
create table if not exists collection_members (
  collection_id uuid not null references collections (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor', 'owner')),
  created_at timestamptz not null default now(),
  primary key (collection_id, user_id)
);

create index if not exists collection_members_user_id_idx on collection_members (user_id);

create table if not exists collection_samples (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references collections (id) on delete cascade,
  created_at timestamptz not null default now(),

  -- Same shape as `samples` above, but Sample IDs are only unique within
  -- a collection — an external collection's own accession numbers have no
  -- reason to avoid colliding with ours or another collection's.
  primary_identifier text not null,
  species text not null,

  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  locality text,

  subspecies text,
  genus text,
  family text,
  taxon_order text,
  taxon_class text,
  collection_date date,
  -- Null means collection_date (if set at all) is a real, fully-known
  -- date — see 0051_collection_date_precision.sql.
  collection_date_precision text
    check (collection_date_precision is null or collection_date_precision in ('day', 'month', 'year')),
  country text,
  specimen_age text check (specimen_age is null or specimen_age in ('Modern', 'Historical')),
  sex text check (sex is null or sex in ('Male', 'Female', 'Unknown')),
  museum_voucher text,
  institution text,
  field_number text,
  secondary_number text,
  collector text,
  tissue_type text,
  preservation_method text,
  storage_location text,
  repository_accession text,
  notes text,

  deleted_at timestamptz,

  constraint collection_samples_coords_paired check ((latitude is null) = (longitude is null))
);

create unique index if not exists collection_samples_collection_id_primary_identifier_active_idx
  on collection_samples (collection_id, primary_identifier)
  where deleted_at is null;

-- Fully user-nameable "Other: specify" fields for a collection's own
-- samples — see supabase/migrations/0043_collection_custom_columns.sql.
-- Always scoped to one collection (unlike sample_custom_columns' optional
-- project scope above), since collection_samples has no account-wide
-- "plain Database page" equivalent to default to.
create table if not exists collection_custom_columns (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references collections (id) on delete cascade,
  created_at timestamptz not null default now(),

  position integer not null,
  label text not null
);

create table if not exists collection_custom_values (
  id uuid primary key default gen_random_uuid(),
  column_id uuid not null references collection_custom_columns (id) on delete cascade,
  sample_id uuid not null references collection_samples (id) on delete cascade,
  updated_at timestamptz not null default now(),

  value text,

  unique (column_id, sample_id)
);

create index if not exists collection_custom_columns_collection_id_idx on collection_custom_columns (collection_id);
create index if not exists collection_custom_values_sample_id_idx on collection_custom_values (sample_id);

-- Saved GBIF species range layers for the Database page's map — see
-- src/lib/gbif.ts. No occurrence data is stored here, just which species
-- and which color style to request occurrence-density tiles in.
create table if not exists gbif_species_layers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  -- GBIF's own numeric identifier for this taxon (its "usageKey"/"key").
  taxon_key bigint not null unique,
  scientific_name text not null,
  rank text,
  style text not null default 'classic.point'
);

-- Caches a GBIF-sourced species photo (+ the usageKey needed to link to
-- its GBIF species page) — see supabase/migrations/0046_species_info_cache.sql,
-- 0047_species_info_cache_drop_description.sql, and
-- src/lib/species-info-store.ts. Shared across every account like
-- gbif_species_layers above, for the same reason: the same species'
-- GBIF profile is identical no matter who's looking it up.
create table if not exists species_info_cache (
  species_name text primary key,
  usage_key integer,
  image_url text,
  image_source text,
  fetched_at timestamptz not null default now()
);

-- Lab Workflow: a project can have any number of customizable workflows,
-- each a sequence of steps tracked per enrolled sample. See
-- supabase/migrations/0007_lab_workflows.sql for the per-table notes.
create table if not exists lab_workflows (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),

  name text not null,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed'))
);

create table if not exists lab_workflow_steps (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references lab_workflows (id) on delete cascade,
  created_at timestamptz not null default now(),

  position integer not null,
  step_key text not null,
  label text not null
);

create table if not exists lab_workflow_samples (
  workflow_id uuid not null references lab_workflows (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (workflow_id, sample_id)
);

create table if not exists lab_workflow_entries (
  id uuid primary key default gen_random_uuid(),
  step_id uuid not null references lab_workflow_steps (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  updated_at timestamptz not null default now(),

  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'done', 'failed')),
  method text,
  date date,
  performed_by text,
  quantification jsonb,
  notes text,

  unique (step_id, sample_id)
);

create index if not exists lab_workflow_steps_workflow_id_idx on lab_workflow_steps (workflow_id);
create index if not exists lab_workflow_samples_sample_id_idx on lab_workflow_samples (sample_id);
create index if not exists lab_workflow_entries_sample_id_idx on lab_workflow_entries (sample_id);

-- References section of a project's Info tab. See
-- supabase/migrations/0010_project_references.sql for the per-column notes.
create table if not exists project_references (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),

  citation text not null,
  sort_key text not null,
  doi text,
  source jsonb
);

create index if not exists project_references_project_id_idx on project_references (project_id);

-- "Bioinformatic notes" tab: a notebook of titled, dated markdown blocks.
-- See supabase/migrations/0015_project_bio_notes_blocks.sql.
create table if not exists project_bio_notes_blocks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  position integer not null,
  title text not null,
  content text not null default ''
);

create index if not exists project_bio_notes_blocks_project_id_idx on project_bio_notes_blocks (project_id);

-- "Lab notes" tab — same shape as project_bio_notes_blocks above. See
-- supabase/migrations/0027_lab_notes_and_note_images.sql.
create table if not exists project_lab_notes_blocks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  position integer not null,
  title text not null,
  content text not null default ''
);

create index if not exists project_lab_notes_blocks_project_id_idx on project_lab_notes_blocks (project_id);

-- Image attachments (gel images, traces, etc.) for the Lab/Bioinformatic
-- notes tabs — added via their own button rather than embedded in a
-- markdown block, since they carry their own metadata. Uses the existing
-- "project-images" storage bucket (see 0008_project_background.sql).
create table if not exists project_lab_note_images (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),

  title text not null,
  notes text,
  sample_ids uuid[] not null default '{}',
  image_url text not null
);

create index if not exists project_lab_note_images_project_id_idx on project_lab_note_images (project_id);

create table if not exists project_bio_note_images (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),

  title text not null,
  notes text,
  sample_ids uuid[] not null default '{}',
  image_url text not null
);

create index if not exists project_bio_note_images_project_id_idx on project_bio_note_images (project_id);

-- Per-value color/shape overrides when a project colors its Samples-tab
-- map by a field (marker_style_field) instead of one flat style — see
-- supabase/migrations/0016_project_marker_styles.sql.
create table if not exists project_marker_styles (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),

  field_key text not null,
  field_value text not null,
  color text not null,
  shape text not null default 'circle'
    check (shape in ('circle', 'square', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star')),

  unique (project_id, field_key, field_value)
);

create index if not exists project_marker_styles_project_id_idx on project_marker_styles (project_id);

-- Custom, free-text columns on a workflow's Simple grid (e.g. an
-- extraction or library name) — see
-- supabase/migrations/0011_lab_workflow_custom_columns.sql.
create table if not exists lab_workflow_custom_columns (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references lab_workflows (id) on delete cascade,
  created_at timestamptz not null default now(),

  position integer not null,
  label text not null
);

create table if not exists lab_workflow_custom_values (
  id uuid primary key default gen_random_uuid(),
  column_id uuid not null references lab_workflow_custom_columns (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  updated_at timestamptz not null default now(),

  value text,

  unique (column_id, sample_id)
);

create index if not exists lab_workflow_custom_columns_workflow_id_idx on lab_workflow_custom_columns (workflow_id);
create index if not exists lab_workflow_custom_values_sample_id_idx on lab_workflow_custom_values (sample_id);

-- The Detailed view's single, fully customizable table per workflow — see
-- supabase/migrations/0012_lab_workflow_detail_columns.sql and
-- 0013_lab_workflow_detail_rows.sql. Status (kind = 'status') is seeded by
-- application code (createWorkflow) for every new workflow.
create table if not exists lab_workflow_detail_columns (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references lab_workflows (id) on delete cascade,
  created_at timestamptz not null default now(),

  position integer not null,
  label text not null,
  kind text not null default 'text' check (kind in ('text', 'date', 'status'))
);

-- One row per attempt at a sample, not one row per sample — a sample that
-- needs to be redone gets a second (or third, ...) row via the "Duplicate
-- row" action, distinguished by attempt_number. Every enrolled sample gets
-- its attempt_number = 1 row from application code (enrollSamples).
create table if not exists lab_workflow_detail_rows (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references lab_workflows (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  created_at timestamptz not null default now(),

  attempt_number integer not null default 1,

  unique (workflow_id, sample_id, attempt_number)
);

create table if not exists lab_workflow_detail_values (
  id uuid primary key default gen_random_uuid(),
  column_id uuid not null references lab_workflow_detail_columns (id) on delete cascade,
  row_id uuid not null references lab_workflow_detail_rows (id) on delete cascade,
  updated_at timestamptz not null default now(),

  value text,

  unique (column_id, row_id)
);

create index if not exists lab_workflow_detail_columns_workflow_id_idx on lab_workflow_detail_columns (workflow_id);
create index if not exists lab_workflow_detail_rows_workflow_id_idx on lab_workflow_detail_rows (workflow_id);
create index if not exists lab_workflow_detail_rows_sample_id_idx on lab_workflow_detail_rows (sample_id);
create index if not exists lab_workflow_detail_values_row_id_idx on lab_workflow_detail_values (row_id);

-- Bioinformatic workflow — the same table design as Lab Workflow above,
-- under its own names, with a different preset vocabulary
-- (src/lib/bio-workflow-steps.ts, bio-workflow-detail-columns.ts). See
-- supabase/migrations/0014_bio_workflows.sql.
create table if not exists bio_workflows (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),

  name text not null,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed'))
);

create table if not exists bio_workflow_steps (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references bio_workflows (id) on delete cascade,
  created_at timestamptz not null default now(),

  position integer not null,
  step_key text not null,
  label text not null
);

create table if not exists bio_workflow_samples (
  workflow_id uuid not null references bio_workflows (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (workflow_id, sample_id)
);

create table if not exists bio_workflow_entries (
  id uuid primary key default gen_random_uuid(),
  step_id uuid not null references bio_workflow_steps (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  updated_at timestamptz not null default now(),

  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'done', 'failed')),
  method text,
  date date,
  performed_by text,
  quantification jsonb,
  notes text,

  unique (step_id, sample_id)
);

create table if not exists bio_workflow_custom_columns (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references bio_workflows (id) on delete cascade,
  created_at timestamptz not null default now(),

  position integer not null,
  label text not null
);

create table if not exists bio_workflow_custom_values (
  id uuid primary key default gen_random_uuid(),
  column_id uuid not null references bio_workflow_custom_columns (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  updated_at timestamptz not null default now(),

  value text,

  unique (column_id, sample_id)
);

create table if not exists bio_workflow_detail_columns (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references bio_workflows (id) on delete cascade,
  created_at timestamptz not null default now(),

  position integer not null,
  label text not null,
  kind text not null default 'text' check (kind in ('text', 'date', 'status'))
);

create table if not exists bio_workflow_detail_rows (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references bio_workflows (id) on delete cascade,
  sample_id uuid not null references samples (id) on delete cascade,
  created_at timestamptz not null default now(),

  attempt_number integer not null default 1,

  unique (workflow_id, sample_id, attempt_number)
);

create table if not exists bio_workflow_detail_values (
  id uuid primary key default gen_random_uuid(),
  column_id uuid not null references bio_workflow_detail_columns (id) on delete cascade,
  row_id uuid not null references bio_workflow_detail_rows (id) on delete cascade,
  updated_at timestamptz not null default now(),

  value text,

  unique (column_id, row_id)
);

-- Field/lab/bioinformatic/other protocols — each either an uploaded PDF or
-- (eventually) built directly in Specibase; see
-- supabase/migrations/0021_protocols.sql.
create table if not exists protocols (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Personal data scoping, same as samples/collections above (see
  -- supabase/migrations/0032_owner_scoping.sql).
  owner_id uuid not null references profiles (id),

  name text not null,
  description text,
  date_added date not null default current_date,
  protocol_type text not null default 'other'
    check (protocol_type in ('field', 'lab', 'bioinformatic', 'other')),
  source_type text not null check (source_type in ('pdf', 'built')),
  pdf_url text,
  pdf_filename text,
  -- Markdown body for a protocol built directly in Specibase (source_type
  -- = 'built'); see supabase/migrations/0026_protocol_content.sql.
  content text
);

-- Lets a protocol be attached to one or more projects, same shape as
-- sample_projects for samples.
create table if not exists protocol_projects (
  protocol_id uuid not null references protocols (id) on delete cascade,
  project_id uuid not null references projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (protocol_id, project_id)
);

-- Lightweight activity feed — one row per meaningful change, shown on
-- /logs. See supabase/migrations/0024_activity_log.sql for the fuller
-- reasoning (no entity_id/diff, just a precomputed summary line).
create table if not exists activity_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  entity_type text not null,
  action text not null,
  summary text not null,

  -- Undo support — see supabase/migrations/0025_undo.sql. null undo_data
  -- means this entry isn't undoable; undone_at marks one that already was.
  undo_data jsonb,
  undone_at timestamptz,

  -- Tags an entry with the project it happened in, so a project's own
  -- Logs tab can show just its slice of the feed. Null means the action
  -- wasn't scoped to one project (most entries today — a sample edit from
  -- the shared Database, say). set null on delete rather than cascade: a
  -- deleted project's log entries stay in the global feed instead of
  -- disappearing with it.
  project_id uuid references projects (id) on delete set null,

  -- Who did it — a denormalized snapshot (their username, or email if
  -- they haven't set one) taken at the moment of the action, same
  -- "precomputed, not joined" approach as summary above. Null means the
  -- entry predates this (or logActivity couldn't resolve a signed-in
  -- account at the time).
  performed_by text,

  -- The real FK counterpart to performed_by — see
  -- supabase/migrations/0038_per_user_project_activity_log.sql. Lets an
  -- account's own cross-project activity actually be queried, not just
  -- displayed. set null on delete, same reasoning as project_id above.
  user_id uuid references profiles (id) on delete set null
);

-- Nav-bar notifications (AccountMenu's bell) — starts with a single kind,
-- "someone shared a project with you," but kept generic (type + project_id)
-- so another kind can be added later without another migration.
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  -- Who sees this in their nav bar.
  user_id uuid not null references profiles (id) on delete cascade,
  type text not null check (type in ('project_shared', 'collection_shared')),

  -- Which project/collection it's about (cascades — a notification
  -- pointing at one that no longer exists has nowhere left to send a
  -- click), and who did the sharing (set null instead: the notification's
  -- own text is rendered once, from whoever was the actor at the time, so
  -- there's nothing left for a deleted actor's id to break).
  project_id uuid references projects (id) on delete cascade,
  collection_id uuid references collections (id) on delete cascade,
  actor_id uuid references profiles (id) on delete set null,

  -- Null means still unseen (shows in the bell); set once the person
  -- clicks it, same single-purpose use as activity_log's undone_at.
  seen_at timestamptz
);

create index if not exists notifications_user_id_unseen_idx
  on notifications (user_id)
  where seen_at is null;

create index if not exists bio_workflow_steps_workflow_id_idx on bio_workflow_steps (workflow_id);
create index if not exists bio_workflow_samples_sample_id_idx on bio_workflow_samples (sample_id);
create index if not exists bio_workflow_entries_sample_id_idx on bio_workflow_entries (sample_id);
create index if not exists bio_workflow_custom_columns_workflow_id_idx on bio_workflow_custom_columns (workflow_id);
create index if not exists bio_workflow_custom_values_sample_id_idx on bio_workflow_custom_values (sample_id);
create index if not exists bio_workflow_detail_columns_workflow_id_idx on bio_workflow_detail_columns (workflow_id);
create index if not exists bio_workflow_detail_rows_workflow_id_idx on bio_workflow_detail_rows (workflow_id);
create index if not exists bio_workflow_detail_rows_sample_id_idx on bio_workflow_detail_rows (sample_id);
create index if not exists bio_workflow_detail_values_row_id_idx on bio_workflow_detail_values (row_id);

-- No client code ever talks to Supabase directly (the app's own API routes
-- do, using the service role key, which bypasses RLS) — this just makes
-- sure that stays true if an anon-key client ever gets added by mistake.
alter table profiles enable row level security;
alter table collaborators enable row level security;
alter table samples enable row level security;
alter table sample_custom_columns enable row level security;
alter table sample_custom_values enable row level security;
alter table projects enable row level security;
alter table project_members enable row level security;
alter table collection_members enable row level security;
alter table sample_projects enable row level security;
alter table collections enable row level security;
alter table collection_samples enable row level security;
alter table collection_custom_columns enable row level security;
alter table collection_custom_values enable row level security;
alter table gbif_species_layers enable row level security;
alter table species_info_cache enable row level security;
alter table lab_workflows enable row level security;
alter table lab_workflow_steps enable row level security;
alter table lab_workflow_samples enable row level security;
alter table lab_workflow_entries enable row level security;
alter table project_references enable row level security;
alter table lab_workflow_custom_columns enable row level security;
alter table lab_workflow_custom_values enable row level security;
alter table lab_workflow_detail_columns enable row level security;
alter table lab_workflow_detail_rows enable row level security;
alter table lab_workflow_detail_values enable row level security;
alter table bio_workflows enable row level security;
alter table bio_workflow_steps enable row level security;
alter table bio_workflow_samples enable row level security;
alter table bio_workflow_entries enable row level security;
alter table bio_workflow_custom_columns enable row level security;
alter table bio_workflow_custom_values enable row level security;
alter table bio_workflow_detail_columns enable row level security;
alter table bio_workflow_detail_rows enable row level security;
alter table bio_workflow_detail_values enable row level security;
alter table project_bio_notes_blocks enable row level security;
alter table project_lab_notes_blocks enable row level security;
alter table project_lab_note_images enable row level security;
alter table project_bio_note_images enable row level security;
alter table project_marker_styles enable row level security;
alter table protocols enable row level security;
alter table protocol_projects enable row level security;
alter table activity_log enable row level security;
alter table notifications enable row level security;

-- Public bucket for images inserted into a project's Background markdown
-- (see src/app/api/projects/[id]/background/images) — public because the
-- app has no per-user auth yet, same reasoning as everything else here.
insert into storage.buckets (id, name, public)
values ('project-images', 'project-images', true)
on conflict (id) do nothing;

-- Public bucket for uploaded protocol PDFs (see src/app/api/protocols/upload).
insert into storage.buckets (id, name, public)
values ('protocol-files', 'protocol-files', true)
on conflict (id) do nothing;

-- Public bucket for profile photos (see src/app/api/profile/avatar).
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;
