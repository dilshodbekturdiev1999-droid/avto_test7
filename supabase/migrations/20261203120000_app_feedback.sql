create table if not exists public.app_feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references public.app_users(id) on delete set null,
  login text,
  rating smallint check (rating between 1 and 5),
  comment text not null default '',
  screen text not null default '',
  viewport text not null default '',
  platform text not null default ''
);
alter table public.app_feedback enable row level security;
