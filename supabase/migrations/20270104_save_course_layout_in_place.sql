-- Update an existing clubhouse course layout in place.
-- The settings page can display a layout that is not marked primary.
-- Saving that layout must keep its id, tee ids, hole ids, and yardages.
-- Staging only until explicit production approval.

alter table public.course_holes
  drop constraint if exists course_holes_layout_id_hole_number_key;
alter table public.course_holes
  add constraint course_holes_layout_id_hole_number_key
  unique (layout_id, hole_number) deferrable initially immediate;

alter table public.course_holes
  drop constraint if exists course_holes_layout_id_stroke_index_key;
alter table public.course_holes
  add constraint course_holes_layout_id_stroke_index_key
  unique (layout_id, stroke_index) deferrable initially immediate;

create or replace function public.faircard_save_course_configuration(
  p_clubhouse_id uuid,
  p_layout_id uuid,
  p_name text,
  p_holes integer,
  p_notes text,
  p_tees jsonb,
  p_hole_rows jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_layout_id uuid;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_tee jsonb;
  v_hole jsonb;
  v_tee_id uuid;
  v_hole_id uuid;
  v_hole_number integer;
  v_yardage integer;
  v_yardage_key text;
  v_other_primary boolean;
begin
  if p_clubhouse_id is null then
    raise exception 'Clubhouse not found.';
  end if;
  if p_holes not in (9, 18) then
    raise exception 'Course layouts must have 9 or 18 holes.';
  end if;
  if v_name is null then
    v_name := 'Main Course';
  end if;
  if jsonb_typeof(p_tees) <> 'array' or jsonb_array_length(p_tees) = 0 then
    raise exception 'Add at least one tee box.';
  end if;
  if jsonb_typeof(p_hole_rows) <> 'array' or jsonb_array_length(p_hole_rows) <> p_holes then
    raise exception 'Exactly % holes are required.', p_holes;
  end if;

  if p_layout_id is not null then
    select id into v_layout_id
    from public.course_layouts
    where id = p_layout_id
      and clubhouse_id = p_clubhouse_id;
    if v_layout_id is null then
      raise exception 'That course layout could not be found for this clubhouse.';
    end if;
  else
    select id into v_layout_id
    from public.course_layouts
    where clubhouse_id = p_clubhouse_id
    order by is_primary desc, created_at asc
    limit 1;
  end if;

  if exists (
    select 1
    from public.course_layouts
    where clubhouse_id = p_clubhouse_id
      and name = v_name
      and id is distinct from v_layout_id
  ) then
    raise exception 'A course layout named % already exists for this clubhouse.', v_name;
  end if;

  if v_layout_id is null then
    insert into public.course_layouts (
      clubhouse_id, name, holes, is_primary, notes
    ) values (
      p_clubhouse_id, v_name, p_holes, true, coalesce(p_notes, '')
    )
    returning id into v_layout_id;
  else
    select exists (
      select 1
      from public.course_layouts
      where clubhouse_id = p_clubhouse_id
        and is_primary
        and id <> v_layout_id
    ) into v_other_primary;

    update public.course_layouts
    set name = v_name,
        holes = p_holes,
        notes = coalesce(p_notes, ''),
        is_primary = case when v_other_primary then is_primary else true end,
        updated_at = now()
    where id = v_layout_id;
  end if;

  set constraints
    course_holes_layout_id_hole_number_key,
    course_holes_layout_id_stroke_index_key
    deferred;

  for v_hole in select value from jsonb_array_elements(p_hole_rows)
  loop
    v_hole_number := (v_hole->>'hole_number')::integer;
    select id into v_hole_id
    from public.course_holes
    where layout_id = v_layout_id
      and hole_number = v_hole_number;

    if v_hole_id is null then
      insert into public.course_holes (
        layout_id, hole_number, name, par, stroke_index
      ) values (
        v_layout_id,
        v_hole_number,
        coalesce(v_hole->>'name', ''),
        (v_hole->>'par')::integer,
        (v_hole->>'stroke_index')::integer
      )
      returning id into v_hole_id;
    else
      update public.course_holes
      set name = coalesce(v_hole->>'name', ''),
          par = (v_hole->>'par')::integer,
          stroke_index = (v_hole->>'stroke_index')::integer,
          updated_at = now()
      where id = v_hole_id;
    end if;
  end loop;

  delete from public.course_holes
  where layout_id = v_layout_id
    and hole_number > p_holes;

  for v_tee in select value from jsonb_array_elements(p_tees)
  loop
    v_tee_id := nullif(v_tee->>'id', '')::uuid;
    if v_tee_id is not null then
      if not exists (
        select 1 from public.course_tees
        where id = v_tee_id and layout_id = v_layout_id
      ) then
        raise exception 'Tee box % does not belong to this course layout.', coalesce(v_tee->>'name', v_tee_id::text);
      end if;
      update public.course_tees
      set name = btrim(v_tee->>'name'),
          color = coalesce(nullif(v_tee->>'color', ''), '#64748b'),
          sort_order = coalesce((v_tee->>'sort_order')::integer, 0),
          gender_category = coalesce(nullif(v_tee->>'gender_category', ''), 'all'),
          updated_at = now()
      where id = v_tee_id;
    else
      insert into public.course_tees (
        layout_id, name, color, sort_order, gender_category
      ) values (
        v_layout_id,
        btrim(v_tee->>'name'),
        coalesce(nullif(v_tee->>'color', ''), '#64748b'),
        coalesce((v_tee->>'sort_order')::integer, 0),
        coalesce(nullif(v_tee->>'gender_category', ''), 'all')
      )
      returning id into v_tee_id;
    end if;

    insert into public.course_tee_ratings (
      tee_id,
      rating_category,
      course_rating,
      slope_rating,
      front_course_rating,
      front_slope_rating,
      back_course_rating,
      back_slope_rating
    ) values (
      v_tee_id,
      'all',
      nullif(v_tee->>'course_rating', '')::numeric,
      nullif(v_tee->>'slope_rating', '')::integer,
      nullif(v_tee->>'front_course_rating', '')::numeric,
      nullif(v_tee->>'front_slope_rating', '')::integer,
      nullif(v_tee->>'back_course_rating', '')::numeric,
      nullif(v_tee->>'back_slope_rating', '')::integer
    )
    on conflict (tee_id, rating_category) do update
    set course_rating = excluded.course_rating,
        slope_rating = excluded.slope_rating,
        front_course_rating = excluded.front_course_rating,
        front_slope_rating = excluded.front_slope_rating,
        back_course_rating = excluded.back_course_rating,
        back_slope_rating = excluded.back_slope_rating,
        updated_at = now();

    for v_hole in select value from jsonb_array_elements(p_hole_rows)
    loop
      v_hole_number := (v_hole->>'hole_number')::integer;
      select id into v_hole_id
      from public.course_holes
      where layout_id = v_layout_id
        and hole_number = v_hole_number;

      v_yardage_key := coalesce(nullif(v_tee->>'id', ''), v_tee->>'name');
      if v_hole->'yardages' ? v_yardage_key
         and jsonb_typeof(v_hole->'yardages'->v_yardage_key) <> 'null' then
        v_yardage := (v_hole->'yardages'->>v_yardage_key)::integer;
        insert into public.course_tee_yardages (tee_id, hole_id, yardage)
        values (v_tee_id, v_hole_id, v_yardage)
        on conflict (tee_id, hole_id) do update
        set yardage = excluded.yardage;
      end if;
    end loop;
  end loop;

  return v_layout_id;
end;
$$;

revoke all on function public.faircard_save_course_configuration(uuid, uuid, text, integer, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.faircard_save_course_configuration(uuid, uuid, text, integer, text, jsonb, jsonb)
  to service_role;
