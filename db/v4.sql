-- Ruchi Vana v4 migration: expense categories + feed tracking.
-- Run once in the Supabase SQL Editor. Idempotent and safe to re-run.

-- Category for each bill (one of the fixed list in js/categories.js), and the
-- quantity for feed purchases.
alter table expenses add column if not exists category text;
alter table expenses add column if not exists feed_kg numeric;

-- Feed inventory, as a single snapshot that depletes at a daily rate.
-- stock_kg is the amount on hand as of `as_of`; project forward with daily_rate_kg.
create table if not exists feed_state (
  id int primary key default 1,
  stock_kg numeric not null default 0,
  as_of date,
  daily_rate_kg numeric not null default 0,
  reorder_kg numeric not null default 0,
  updated_at timestamptz not null default now(),
  constraint feed_state_singleton check (id = 1)
);
insert into feed_state (id) values (1) on conflict (id) do nothing;
alter table feed_state enable row level security;

notify pgrst, 'reload schema';
