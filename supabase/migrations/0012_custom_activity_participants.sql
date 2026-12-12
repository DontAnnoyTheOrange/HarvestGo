alter table public.activity_attendance
  alter column participant_type_id drop not null,
  add column participant_type_name text;

alter table public.activity_attendance
  add constraint activity_attendance_type_required check (
    (participant_type_id is not null and participant_type_name is null)
    or (
      participant_type_id is null
      and participant_type_name is not null
      and char_length(btrim(participant_type_name)) between 1 and 80
    )
  );

create unique index activity_attendance_custom_name_uq
  on public.activity_attendance (activity_id, lower(btrim(participant_type_name)))
  where participant_type_id is null;

drop policy if exists attendance_delete on public.activity_attendance;
create policy attendance_delete on public.activity_attendance
  for delete to authenticated
  using (
    (select private.is_gm())
    or (
      (select private.is_active_user())
      and exists (
        select 1
          from public.service_activities a
         where a.id = activity_attendance.activity_id
           and a.created_by = (select auth.uid())
      )
    )
  );

create or replace function public.save_service_activity(
  p_id uuid,
  p_service_type public.service_type,
  p_title text,
  p_activity_date date,
  p_description text,
  p_scope text,
  p_attendance jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_attendance jsonb := coalesce(p_attendance, '[]'::jsonb);
begin
  if jsonb_typeof(v_attendance) <> 'array' then
    raise exception 'INVALID_ATTENDANCE' using errcode = 'HG400';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(v_attendance) as e
     where jsonb_typeof(e) is distinct from 'object'
        or (e ? 'participantTypeId') = (e ? 'participantTypeName')
        or jsonb_typeof(e -> 'male') is distinct from 'number'
        or jsonb_typeof(e -> 'female') is distinct from 'number'
        or (e ->> 'male')::numeric <> trunc((e ->> 'male')::numeric)
        or (e ->> 'female')::numeric <> trunc((e ->> 'female')::numeric)
        or (e ->> 'male')::numeric not between 0 and 100000
        or (e ->> 'female')::numeric not between 0 and 100000
        or (
          e ? 'participantTypeName'
          and (
            jsonb_typeof(e -> 'participantTypeName') is distinct from 'string'
            or char_length(btrim(e ->> 'participantTypeName')) not between 1 and 80
          )
        )
  ) then
    raise exception 'INVALID_ATTENDANCE' using errcode = 'HG400';
  end if;

  if exists (
    with named_rows as (
      select lower(btrim(coalesce(
        nullif(e ->> 'participantTypeName', ''),
        pt.name
      ))) as participant_name
        from jsonb_array_elements(v_attendance) as e
        left join public.participant_types pt
          on pt.id = case when e ? 'participantTypeId' then (e ->> 'participantTypeId')::smallint end
    )
    select 1
      from named_rows
     group by participant_name
    having count(*) > 1
  ) then
    raise exception 'DUPLICATE_PARTICIPANT_TYPE' using errcode = '23505';
  end if;

  if p_id is null then
    insert into public.service_activities (service_type, title, activity_date, description, scope)
    values (p_service_type, p_title, p_activity_date, p_description, p_scope)
    returning id into v_id;
  else
    update public.service_activities
       set service_type = p_service_type,
           title = p_title,
           activity_date = p_activity_date,
           description = p_description,
           scope = p_scope
     where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'ACTIVITY_NOT_FOUND_OR_FORBIDDEN';
    end if;
  end if;

  delete from public.activity_attendance where activity_id = v_id;

  insert into public.activity_attendance (
    activity_id, participant_type_id, participant_type_name, male_count, female_count
  )
  select v_id,
         case when e ? 'participantTypeId' then (e ->> 'participantTypeId')::smallint end,
         case when e ? 'participantTypeName' then btrim(e ->> 'participantTypeName') end,
         (e ->> 'male')::integer,
         (e ->> 'female')::integer
    from jsonb_array_elements(v_attendance) as e;

  return v_id;
end;
$$;

revoke all on function public.save_service_activity(uuid, public.service_type, text, date, text, text, jsonb) from public, anon;
grant execute on function public.save_service_activity(uuid, public.service_type, text, date, text, text, jsonb) to authenticated;
