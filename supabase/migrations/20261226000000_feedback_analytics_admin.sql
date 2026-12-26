-- Feedback submissions, anonymous analytics, administrator sessions, rate limits and the audit log.
-- Every table is private: row-level security is enabled with no policies, and the anon and
-- authenticated API roles receive no privileges. Only the server (DATABASE_URL role) reads or writes.

create table if not exists public.feedback_submissions (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 2 and 100),
  phone_e164 text not null check (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  email text check (email is null or (char_length(email) between 3 and 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  category text not null check (category in (
    'website_experience', 'missing_product', 'incorrect_product_info', 'missing_category',
    'search', 'recommendations', 'comparison', 'general'
  )),
  message text not null check (char_length(message) between 10 and 2000),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'resolved')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 5000),
  consent_version text not null check (char_length(consent_version) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists feedback_submissions_created_idx on public.feedback_submissions (created_at desc);
create index if not exists feedback_submissions_status_idx on public.feedback_submissions (status, created_at desc);

create table if not exists public.rate_limits (
  bucket text primary key check (char_length(bucket) between 1 and 200),
  window_started_at timestamptz not null,
  hits integer not null default 0 check (hits >= 0)
);

create table if not exists public.admin_sessions (
  token_hash text primary key check (char_length(token_hash) = 64),
  admin_id text not null check (char_length(admin_id) between 1 and 40),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create index if not exists admin_sessions_expiry_idx on public.admin_sessions (expires_at);

-- The last accepted TOTP time step per administrator, so a code can be used only once.
create table if not exists public.admin_totp_steps (
  admin_id text primary key check (char_length(admin_id) between 1 and 40),
  last_step bigint not null check (last_step >= 0)
);

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  admin_id text not null check (char_length(admin_id) between 1 and 40),
  action text not null check (char_length(action) between 1 and 60),
  target text check (target is null or char_length(target) <= 120),
  metadata jsonb not null default '{}'::jsonb check (pg_column_size(metadata) <= 4000)
);

create or replace function public.admin_audit_log_is_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'admin_audit_log is append-only';
end;
$$;

drop trigger if exists admin_audit_log_append_only on public.admin_audit_log;
create trigger admin_audit_log_append_only
  before update or delete on public.admin_audit_log
  for each row execute function public.admin_audit_log_is_append_only();

-- Anonymous page-level analytics. No IP address, no user agent, no account identifier is stored.
-- session_id is a random value generated in the visitor's browser tab (sessionStorage).
create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  session_id text not null check (session_id ~ '^[a-f0-9-]{36}$'),
  event_type text not null check (event_type in ('page_view', 'category_view', 'product_view')),
  path text not null check (char_length(path) between 1 and 200 and left(path, 1) = '/'),
  category_slug text check (category_slug is null or category_slug ~ '^[a-z0-9-]{1,60}$'),
  product_slug text check (product_slug is null or product_slug ~ '^[a-z0-9-]{1,120}$'),
  device text not null default 'unknown' check (device in ('mobile', 'tablet', 'desktop', 'unknown'))
);

create index if not exists analytics_events_time_idx on public.analytics_events (occurred_at desc);

-- Retention: analytics 180 days, expired sessions and rate-limit windows 1 day after expiry.
-- Feedback is kept until an administrator deletes it (see docs/PRIVACY_OPERATIONS.md).
create or replace function public.purge_expired_records()
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from public.analytics_events where occurred_at < now() - interval '180 days';
  delete from public.admin_sessions where expires_at < now() - interval '1 day';
  delete from public.rate_limits where window_started_at < now() - interval '1 day';
end;
$$;

alter table public.feedback_submissions enable row level security;
alter table public.rate_limits enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.admin_totp_steps enable row level security;
alter table public.admin_audit_log enable row level security;
alter table public.analytics_events enable row level security;

revoke all on public.feedback_submissions, public.rate_limits, public.admin_sessions,
  public.admin_totp_steps, public.admin_audit_log, public.analytics_events
  from public, anon, authenticated;
