-- Fix ambiguous clubhouse_id in faircard_approve_membership_handicap.
-- RETURNS TABLE(... clubhouse_id uuid) makes bare "clubhouse_id" a PL/pgSQL
-- variable, which collides with table columns in UPDATE ... WHERE clauses.
-- Qualify table columns; preserve auth checks, isolation, history, and grants.

begin;

create or replace function public.faircard_approve_membership_handicap(
  p_manager_id uuid,
  p_membership_id uuid,
  p_starting_handicap numeric,
  p_notes text default ''
)
returns table (
  membership_id uuid,
  golfer_id uuid,
  updated_global boolean,
  clubhouse_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_authorized boolean := false;
  v_manager_clubhouse uuid;
  v_membership public.clubhouse_memberships%rowtype;
  v_golfer public.golfers%rowtype;
  v_now timestamptz := now();
  v_notes text := coalesce(nullif(trim(p_notes), ''), 'Manager assigned initial FairCard Handicap');
  v_can_set_global boolean;
  v_updated_global boolean := false;
  v_rows integer;
begin
  if p_manager_id is null or p_membership_id is null then
    raise exception 'Manager authorization is required';
  end if;

  if p_starting_handicap is null
     or p_starting_handicap < -10.0
     or p_starting_handicap > 54.0 then
    raise exception 'Invalid FairCard Handicap value';
  end if;

  -- Authorized association only (never by course name)
  select m.clubhouse_id
    into v_manager_clubhouse
  from public.managers m
  where m.id = p_manager_id;

  if v_manager_clubhouse is null then
    raise exception 'Manager is not authorized for any clubhouse';
  end if;

  select exists (
    select 1
    from public.clubhouse_managers cm
    where cm.manager_id = p_manager_id
      and cm.clubhouse_id = v_manager_clubhouse
  ) into v_authorized;

  if not v_authorized then
    raise exception 'Manager is not authorized for this clubhouse';
  end if;

  select *
    into v_membership
  from public.clubhouse_memberships cm
  where cm.id = p_membership_id
    and cm.clubhouse_id = v_manager_clubhouse
  for update;

  if not found then
    raise exception 'Membership not found for this clubhouse';
  end if;

  if v_membership.handicap_review_status <> 'pending_review' then
    raise exception 'This golfer has already been reviewed';
  end if;

  select *
    into v_golfer
  from public.golfers g
  where g.id = v_membership.golfer_id
  for update;

  if not found then
    raise exception 'Golfer account not found';
  end if;

  update public.clubhouse_memberships as cm
  set provisional_handicap = p_starting_handicap,
      handicap_review_status = 'manager_approved',
      review_notes = coalesce(p_notes, ''),
      reviewed_by_manager_id = p_manager_id,
      reviewed_at = v_now,
      updated_at = v_now
  where cm.id = v_membership.id
    and cm.clubhouse_id = v_manager_clubhouse
    and cm.handicap_review_status = 'pending_review';

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'This golfer has already been reviewed';
  end if;

  insert into public.handicap_history (
    golfer_id,
    clubhouse_id,
    previous_handicap,
    new_handicap,
    changed_at,
    manager_id,
    reason,
    source,
    scope
  ) values (
    v_golfer.id,
    v_membership.clubhouse_id,
    v_membership.provisional_handicap,
    p_starting_handicap,
    v_now,
    p_manager_id,
    v_notes,
    'manager_approval',
    'clubhouse_provisional'
  );

  -- Never overwrite established global FairCard / official handicaps
  v_can_set_global :=
    v_golfer.handicap_status = 'pending_review'
    and v_golfer.faircard_handicap is null;

  if v_can_set_global then
    update public.golfers as g
    set faircard_handicap = p_starting_handicap,
        handicap_status = 'manager_approved',
        updated_at = v_now
    where g.id = v_golfer.id
      and g.handicap_status = 'pending_review'
      and g.faircard_handicap is null;

    get diagnostics v_rows = row_count;
    if v_rows = 1 then
      insert into public.handicap_history (
        golfer_id,
        clubhouse_id,
        previous_handicap,
        new_handicap,
        changed_at,
        manager_id,
        reason,
        source,
        scope
      ) values (
        v_golfer.id,
        v_membership.clubhouse_id,
        v_golfer.faircard_handicap,
        p_starting_handicap,
        v_now,
        p_manager_id,
        coalesce(
          nullif(trim(p_notes), ''),
          'Initial FairCard Handicap approved by clubhouse manager'
        ),
        'manager_approval',
        'global'
      );
      v_updated_global := true;
    end if;
  end if;

  update public.manager_notifications as mn
  set read_at = v_now
  where mn.clubhouse_id = v_membership.clubhouse_id
    and mn.type = 'handicap_review_required'
    and mn.related_golfer_id = v_golfer.id
    and mn.read_at is null;

  membership_id := v_membership.id;
  golfer_id := v_golfer.id;
  updated_global := v_updated_global;
  clubhouse_id := v_membership.clubhouse_id;
  return next;
end;
$$;

revoke all on function public.faircard_approve_membership_handicap(uuid, uuid, numeric, text)
  from public;
revoke all on function public.faircard_approve_membership_handicap(uuid, uuid, numeric, text)
  from anon;
revoke all on function public.faircard_approve_membership_handicap(uuid, uuid, numeric, text)
  from authenticated;
grant execute on function public.faircard_approve_membership_handicap(uuid, uuid, numeric, text)
  to service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'faircard_admin') then
    execute 'revoke all on function public.faircard_approve_membership_handicap(uuid, uuid, numeric, text) from faircard_admin';
  end if;
exception
  when undefined_object then null;
end $$;

commit;
