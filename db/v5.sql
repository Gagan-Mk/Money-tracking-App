-- Ruchi Vana — migration v5: Web Push notification subscriptions.
-- Run this in the Supabase SQL editor.

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  person_id text,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz default now()
);

alter table push_subscriptions enable row level security;

-- Tell PostgREST to reload its schema cache.
notify pgrst, 'reload schema';
