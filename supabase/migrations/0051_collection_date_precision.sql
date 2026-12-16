-- Run this once in the Supabase SQL Editor.
-- Lets a sample's collection date be entered as just a year or a
-- month-year, not only a full day-month-year — collection_date itself
-- still always holds a complete date (the day/month defaults to "01"
-- when not actually known), with how much of it is real tracked here.
-- Null means a real, fully-known date (or no date at all) — every row
-- existing before this column was added is a real full date, so leaving
-- it unset there is exactly right, not a value that needs backfilling.
alter table samples add column if not exists collection_date_precision text
  check (collection_date_precision is null or collection_date_precision in ('day', 'month', 'year'));
alter table collection_samples add column if not exists collection_date_precision text
  check (collection_date_precision is null or collection_date_precision in ('day', 'month', 'year'));
