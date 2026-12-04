-- Archive operational records without removing their source rows or stored files.

alter table public.harvest_records
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles(id);
alter table public.expenses
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles(id);
alter table public.sales_records
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles(id);
alter table public.operational_issues
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles(id);
alter table public.documents
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles(id);
alter table public.reports
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles(id);

create index harvest_records_archived_at_idx on public.harvest_records (archived_at);
create index expenses_archived_at_idx on public.expenses (archived_at);
create index sales_records_archived_at_idx on public.sales_records (archived_at);
create index operational_issues_archived_at_idx on public.operational_issues (archived_at);
create index documents_archived_at_idx on public.documents (archived_at);
create index reports_archived_at_idx on public.reports (archived_at);

-- Archive metadata is only writable by the GM; existing owner-edit policies remain intact.
create or replace function private.guard_archive_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (new.archived_at is distinct from old.archived_at
      or new.archived_by is distinct from old.archived_by)
     and not private.is_gm() then
    raise exception using errcode = '42501', message = 'GENERAL_MANAGER_REQUIRED_TO_ARCHIVE';
  end if;
  return new;
end;
$$;

create trigger harvest_records_archive_gm_only
  before update of archived_at, archived_by on public.harvest_records
  for each row execute function private.guard_archive_fields();
create trigger expenses_archive_gm_only
  before update of archived_at, archived_by on public.expenses
  for each row execute function private.guard_archive_fields();
create trigger sales_records_archive_gm_only
  before update of archived_at, archived_by on public.sales_records
  for each row execute function private.guard_archive_fields();
create trigger operational_issues_archive_gm_only
  before update of archived_at, archived_by on public.operational_issues
  for each row execute function private.guard_archive_fields();
create trigger documents_archive_gm_only
  before update of archived_at, archived_by on public.documents
  for each row execute function private.guard_archive_fields();
create trigger reports_archive_gm_only
  before update of archived_at, archived_by on public.reports
  for each row execute function private.guard_archive_fields();

-- Reports have no existing UPDATE policy. Grant the GM only the row-level access needed to archive.
create policy reports_archive_update on public.reports for update to authenticated
  using ((select private.is_gm()))
  with check ((select private.is_gm()));

-- Remove permanent-delete access for records now managed through archive/unarchive.
drop policy if exists harvest_records_delete on public.harvest_records;
drop policy if exists expenses_delete on public.expenses;
drop policy if exists sales_records_delete on public.sales_records;
drop policy if exists service_activities_delete on public.service_activities;
drop policy if exists operational_issues_delete on public.operational_issues;
drop policy if exists documents_delete on public.documents;
drop policy if exists reports_delete on public.reports;
revoke delete on table public.harvest_records, public.expenses, public.sales_records,
  public.service_activities, public.operational_issues, public.documents, public.reports
  from authenticated;

-- A linked sale contributes to a harvest only while the sale is active.
create or replace function private.sync_sales_harvest_quantity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_crop_id uuid;
  v_harvest_quantity numeric(12,3);
  v_harvest_unit public.quantity_unit;
  v_harvest_archived_at timestamptz;
begin
  if auth.uid() is null or not private.is_active_user() then
    raise exception using errcode = '42501', message = 'ACTIVE_USER_REQUIRED';
  end if;

  if tg_op in ('UPDATE', 'DELETE')
     and old.harvest_id is not null and old.archived_at is null then
    update public.harvest_records
       set linked_sales_quantity = linked_sales_quantity - old.quantity
     where id = old.harvest_id;
  end if;

  if tg_op <> 'DELETE' and new.harvest_id is not null and new.archived_at is null then
    if new.sale_type <> 'raw' or new.quantity is null or new.unit is null then
      raise exception using errcode = '23514', message = 'LINKED_SALE_REQUIRES_RAW_QUANTITY';
    end if;

    select crop_id, quantity, unit, archived_at
      into v_crop_id, v_harvest_quantity, v_harvest_unit, v_harvest_archived_at
      from public.harvest_records
     where id = new.harvest_id
     for update;

    if not found then
      raise exception using errcode = '23503', message = 'LINKED_HARVEST_NOT_FOUND';
    end if;
    if v_harvest_archived_at is not null then
      raise exception using errcode = '23514', message = 'LINKED_HARVEST_ARCHIVED';
    end if;
    if new.crop_id <> v_crop_id or new.unit <> v_harvest_unit then
      raise exception using errcode = '23514', message = 'LINKED_HARVEST_MISMATCH';
    end if;

    update public.harvest_records
       set linked_sales_quantity = linked_sales_quantity + new.quantity
     where id = new.harvest_id
       and linked_sales_quantity + new.quantity <= v_harvest_quantity;

    if not found then
      raise exception using errcode = '23514', message = 'LINKED_HARVEST_QUANTITY_EXCEEDED';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists sales_sync_harvest_quantity on public.sales_records;
create trigger sales_sync_harvest_quantity
  before insert or update of harvest_id, crop_id, sale_type, quantity, unit, archived_at or delete
  on public.sales_records
  for each row execute function private.sync_sales_harvest_quantity();

create or replace function private.prevent_archiving_harvest_with_active_sales()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.archived_at is null and new.archived_at is not null
     and exists (
       select 1 from public.sales_records s
        where s.harvest_id = old.id and s.archived_at is null
     ) then
    raise exception using errcode = '23514', message = 'HARVEST_HAS_ACTIVE_LINKED_SALES';
  end if;
  return new;
end;
$$;

create trigger harvest_records_archive_linked_sales
  before update of archived_at on public.harvest_records
  for each row execute function private.prevent_archiving_harvest_with_active_sales();

create or replace function private.guard_activity_archive_status()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and not private.is_gm() then
    raise exception using errcode = '42501', message = 'GENERAL_MANAGER_REQUIRED_TO_ARCHIVE';
  end if;
  return new;
end;
$$;

create trigger service_activities_archive_gm_only
  before update of status on public.service_activities
  for each row execute function private.guard_activity_archive_status();

create or replace function public.dashboard_summary(p_from date, p_to date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'harvest_kg',
      coalesce((select sum(case h.unit when 'kg' then h.quantity when 'g' then h.quantity / 1000 end)
                from public.harvest_records h
                where h.archived_at is null and h.harvest_date between p_from and p_to and h.unit in ('kg', 'g')), 0),
    'harvest_pcs',
      coalesce((select sum(h.quantity) from public.harvest_records h
                where h.archived_at is null and h.harvest_date between p_from and p_to and h.unit = 'pcs'), 0),
    'harvest_records',
      (select count(*) from public.harvest_records h where h.archived_at is null and h.harvest_date between p_from and p_to),
    'sales_raw',
      coalesce((select sum(s.amount) from public.sales_records s
                where s.archived_at is null and s.sale_date between p_from and p_to and s.sale_type = 'raw'), 0),
    'sales_value_added',
      coalesce((select sum(s.amount) from public.sales_records s
                where s.archived_at is null and s.sale_date between p_from and p_to and s.sale_type = 'value_added'), 0),
    'expenses_total',
      coalesce((select sum(e.amount) from public.expenses e
                where e.archived_at is null and e.expense_date between p_from and p_to), 0)
  );
$$;

create or replace function public.report_quarter_data(p_year integer, p_quarter integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_from date;
  v_to date;
begin
  if p_quarter is null or p_quarter not between 1 and 4 or p_year is null or p_year not between 2020 and 2100 then
    raise exception 'INVALID_PERIOD';
  end if;
  v_from := make_date(p_year, (p_quarter - 1) * 3 + 1, 1);
  v_to := (v_from + interval '3 months' - interval '1 day')::date;

  return jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'categories', (
      select coalesce(jsonb_agg(c.name order by c.sort_order), '[]'::jsonb) from public.crop_categories c
    ),
    'services', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'serviceType', s.service_type, 'activities', s.activities, 'titles', s.titles,
               'male', s.male, 'female', s.female) order by s.ord), '[]'::jsonb)
      from (
        select a.service_type::text as service_type,
               case a.service_type when 'training' then 1 when 'technical_assistance' then 2
                                   when 'iec_distribution' then 3 else 4 end as ord,
               count(*)::int as activities,
               jsonb_agg(a.title order by a.activity_date, a.created_at) as titles,
               coalesce(sum(att.male), 0)::int as male,
               coalesce(sum(att.female), 0)::int as female
          from public.service_activities a
          left join lateral (
                 select sum(t.male_count) as male, sum(t.female_count) as female
                   from public.activity_attendance t where t.activity_id = a.id) att on true
         where a.activity_date between v_from and v_to and a.status = 'active'
         group by a.service_type
      ) s
    ),
    'participantTypes', (
      select coalesce(jsonb_agg(pt.name order by pt.sort_order), '[]'::jsonb)
        from public.participant_types pt
       where exists (
         select 1 from public.activity_attendance t
           join public.service_activities a on a.id = t.activity_id
          where t.participant_type_id = pt.id
            and a.activity_date between v_from and v_to
            and a.status = 'active'
            and (t.male_count + t.female_count) > 0)
    ),
    'yield', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'category', y.category, 'crop', y.crop, 'kg', y.kg, 'pcs', y.pcs)
               order by y.cat_order, y.crop), '[]'::jsonb)
      from (
        select cc.name as category, cc.sort_order as cat_order, c.name as crop,
               coalesce(sum(case h.unit when 'kg' then h.quantity when 'g' then h.quantity / 1000 end), 0) as kg,
               coalesce(sum(case when h.unit = 'pcs' then h.quantity end), 0) as pcs
          from public.harvest_records h
          join public.crops c on c.id = h.crop_id
          join public.crop_categories cc on cc.id = c.category_id
         where h.archived_at is null and h.harvest_date between v_from and v_to
         group by cc.name, cc.sort_order, c.name
      ) y
    ),
    'cost', (
      select coalesce(jsonb_agg(jsonb_build_object('category', k.category, 'label', k.crop, 'amount', k.amount)
               order by k.cat_order, k.crop), '[]'::jsonb)
      from (
        select cc.name as category, cc.sort_order as cat_order, c.name as crop, sum(e.amount) as amount
          from public.expenses e
          join public.crops c on c.id = e.crop_id
          join public.crop_categories cc on cc.id = c.category_id
         where e.archived_at is null and e.expense_date between v_from and v_to
         group by cc.name, cc.sort_order, c.name
      ) k
    ),
    'sales', (
      select coalesce(jsonb_agg(jsonb_build_object('category', k.category, 'label', k.crop, 'amount', k.amount)
               order by k.cat_order, k.crop), '[]'::jsonb)
      from (
        select cc.name as category, cc.sort_order as cat_order, c.name as crop, sum(s.amount) as amount
          from public.sales_records s
          join public.crops c on c.id = s.crop_id
          join public.crop_categories cc on cc.id = c.category_id
         where s.archived_at is null and s.sale_date between v_from and v_to and s.sale_type = 'raw'
         group by cc.name, cc.sort_order, c.name
      ) k
    ),
    'income', (
      select coalesce(jsonb_agg(jsonb_build_object('category', k.category, 'label', k.label, 'amount', k.amount)
               order by k.cat_order, k.label), '[]'::jsonb)
      from (
        select cc.name as category, cc.sort_order as cat_order,
               case when s.sale_type = 'value_added' then s.product_name else c.name end as label,
               sum(s.amount) as amount
          from public.sales_records s
          join public.crops c on c.id = s.crop_id
          join public.crop_categories cc on cc.id = c.category_id
         where s.archived_at is null and s.sale_date between v_from and v_to
         group by cc.name, cc.sort_order, case when s.sale_type = 'value_added' then s.product_name else c.name end
      ) k
    ),
    'issues', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'date', i.issue_date, 'problem', i.problem,
               'actionTaken', i.action_taken, 'recommendation', i.recommendation)
               order by i.issue_date, i.created_at), '[]'::jsonb)
        from public.operational_issues i
       where i.archived_at is null and i.issue_date between v_from and v_to
    )
  );
end;
$$;
