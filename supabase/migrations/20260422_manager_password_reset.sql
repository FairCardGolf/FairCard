-- Manager Hub password reset tokens + session versioning for logout-on-reset.
-- Token plaintext is never stored — only SHA-256 hashes.
-- Do not grant this table (or password columns) to faircard_admin / Owner Portal.

begin;

alter table public.managers
  add column if not exists session_version integer not null default 1;

alter table public.managers
  add column if not exists password_changed_at timestamptz;

comment on column public.managers.session_version is
  'Incremented on password change/reset; JWT session_version must match.';
comment on column public.managers.password_changed_at is
  'Last time the manager password hash was rotated.';

create table if not exists public.manager_password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  manager_id uuid not null references public.managers (id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  request_ip text,
  constraint manager_password_reset_tokens_token_hash_key unique (token_hash),
  constraint manager_password_reset_tokens_hash_hex
    check (token_hash ~ '^[0-9a-f]{64}$')
);

create index if not exists manager_password_reset_tokens_manager_id_idx
  on public.manager_password_reset_tokens (manager_id);

create index if not exists manager_password_reset_tokens_expires_at_idx
  on public.manager_password_reset_tokens (expires_at);

comment on table public.manager_password_reset_tokens is
  'Single-use Manager Hub password reset tokens (hash only). Owner Portal must not read this table.';

alter table public.manager_password_reset_tokens enable row level security;
alter table public.manager_password_reset_tokens force row level security;

-- Fail closed: no policies for anon/authenticated. service_role bypasses RLS.
revoke all on table public.manager_password_reset_tokens from public;
revoke all on table public.manager_password_reset_tokens from anon;
revoke all on table public.manager_password_reset_tokens from authenticated;
-- Owner Portal role must never see reset material (role may not exist in all envs).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'faircard_admin') then
    execute 'revoke all on table public.manager_password_reset_tokens from faircard_admin';
    execute 'revoke select (session_version, password_changed_at, password_hash) on table public.managers from faircard_admin';
  end if;
exception
  when undefined_table then null;
  when undefined_column then null;
  when undefined_object then null;
end $$;

grant select, insert, update, delete on table public.manager_password_reset_tokens
  to service_role;

-- Atomic claim + password rotate (single transaction). Returns one row on success.
create or replace function public.consume_manager_password_reset(
  p_token_hash text,
  p_password_hash text
)
returns table (
  manager_id uuid,
  username text,
  email text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token_id uuid;
  v_manager_id uuid;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  if p_password_hash is null or length(p_password_hash) < 20 then
    return;
  end if;

  update public.manager_password_reset_tokens t
     set used_at = now()
   where t.token_hash = p_token_hash
     and t.used_at is null
     and t.expires_at > now()
  returning t.id, t.manager_id into v_token_id, v_manager_id;

  if v_token_id is null then
    return;
  end if;

  update public.managers m
     set password_hash = p_password_hash,
         session_version = coalesce(m.session_version, 1) + 1,
         password_changed_at = now(),
         updated_at = now()
   where m.id = v_manager_id;

  update public.manager_password_reset_tokens t
     set used_at = coalesce(t.used_at, now())
   where t.manager_id = v_manager_id
     and t.used_at is null;

  return query
    select m.id, m.username, m.email
      from public.managers m
     where m.id = v_manager_id;
end;
$$;

revoke all on function public.consume_manager_password_reset(text, text) from public;
revoke all on function public.consume_manager_password_reset(text, text) from anon;
revoke all on function public.consume_manager_password_reset(text, text) from authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'faircard_admin') then
    execute 'revoke all on function public.consume_manager_password_reset(text, text) from faircard_admin';
  end if;
exception
  when undefined_object then null;
end $$;

grant execute on function public.consume_manager_password_reset(text, text) to service_role;

commit;
