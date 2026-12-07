-- FairCard — legal documents + mandatory acceptance records
-- Non-destructive. Safe to re-run.
-- Does not delete managers, clubhouses, competitions, or scores.
-- Seeds Terms/Privacy v1.0 as DRAFT (not active). Activate only after owner approval.
--
-- IMPORTANT: Validate on a test database before production.
-- Run after 20260415_permanent_competition_join_codes.sql.
--
-- To activate after approval (example — do not run until approved):
--   update public.legal_documents
--     set status = 'active', effective_at = now()
--     where document_type = 'terms' and version = '1.0';
--   update public.legal_documents
--     set status = 'active', effective_at = now()
--     where document_type = 'privacy' and version = '1.0';

BEGIN;

create table if not exists public.legal_documents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  document_type text not null
    check (document_type in ('terms', 'privacy')),
  version text not null,
  title text not null,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'retired')),
  effective_at timestamptz,
  content_hash text not null,
  content_text text not null,
  notes text not null default '',
  unique (document_type, version)
);

-- At most one active document per type
create unique index if not exists legal_documents_one_active_uidx
  on public.legal_documents (document_type)
  where status = 'active';

create table if not exists public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  accepted_at timestamptz not null default now(),
  account_id uuid not null,
  account_type text not null
    check (account_type in ('manager', 'golfer')),
  document_id uuid not null references public.legal_documents (id) on delete restrict,
  document_type text not null
    check (document_type in ('terms', 'privacy')),
  document_version text not null,
  content_hash text not null,
  acceptance_method text not null default 'checkbox_web'
);

create unique index if not exists legal_acceptances_account_doc_version_uidx
  on public.legal_acceptances (
    account_id,
    account_type,
    document_type,
    document_version
  );

create index if not exists legal_acceptances_account_idx
  on public.legal_acceptances (account_type, account_id, accepted_at desc);

alter table public.legal_documents enable row level security;
alter table public.legal_acceptances enable row level security;

grant select, insert, update on table public.legal_documents to service_role;
revoke delete on table public.legal_documents from service_role;

grant select, insert on table public.legal_acceptances to service_role;
revoke update, delete on table public.legal_acceptances from service_role;

-- Placeholder draft rows (content_text replaced/synced by app seed helper).
-- Hash/content may be refreshed by the application; status remains draft.
insert into public.legal_documents (
  document_type, version, title, status, content_hash, content_text, notes
)
values
  (
    'terms',
    '1.0',
    'FairCard Terms and Conditions',
    'draft',
    'pending-app-seed',
    'Draft placeholder — synced by FairCard application seed.',
    'Do not activate until owner approves the draft Terms.'
  ),
  (
    'privacy',
    '1.0',
    'FairCard Privacy Policy',
    'draft',
    'pending-app-seed',
    'Draft placeholder — synced by FairCard application seed.',
    'Do not activate until owner approves the draft Privacy Policy.'
  )
on conflict (document_type, version) do nothing;

COMMIT;
