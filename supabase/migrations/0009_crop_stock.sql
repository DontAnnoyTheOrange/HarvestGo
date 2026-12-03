-- Crop stock is derived from harvests, approvals, and sales linked to harvests.
-- Run only after 0001-0008 have been installed.

insert into public.crop_categories (name, sort_order)
values ('Root Crops', 7)
on conflict (name) do nothing;

create function private.normalize_crop_name(p_name text) returns text
language sql
immutable
set search_path = ''
as $$
  select case pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_name, '')), '\s+', ' ', 'g'))
    when 'mushrooms' then 'mushroom'
    else pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_name, '')), '\s+', ' ', 'g'))
  end;
$$;

create function private.prevent_duplicate_crop_name() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.name is not distinct from old.name
     and not (new.is_active and not old.is_active) then
    return new;
  end if;

  if exists (
    select 1
      from public.crops c
     where c.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
       and private.normalize_crop_name(c.name) = private.normalize_crop_name(new.name)
  ) then
    raise exception using errcode = 'HG460', message = 'CROP_NAME_DUPLICATE';
  end if;
  return new;
end;
$$;

revoke all on function private.normalize_crop_name(text) from public, anon, authenticated;
revoke all on function private.prevent_duplicate_crop_name() from public, anon, authenticated;

create trigger crops_prevent_duplicate_normalized_name
  before insert or update of name, is_active on public.crops
  for each row execute function private.prevent_duplicate_crop_name();

create view public.crop_stock
with (security_invoker = true)
as
with harvest_totals as (
  select h.crop_id,
         coalesce(sum(case when h.unit = 'kg' then h.quantity * 1000 else h.quantity end)
           filter (where h.unit in ('kg', 'g')), 0) as harvested_grams,
         coalesce(sum(h.quantity) filter (where h.unit = 'pcs'), 0) as harvested_pieces
    from public.harvest_records h
   group by h.crop_id
),
request_totals as (
  select r.crop_id,
         coalesce(sum(case when r.unit = 'kg' then r.quantity * 1000 else r.quantity end)
           filter (where r.unit in ('kg', 'g')), 0) as approved_request_grams,
         coalesce(sum(r.quantity) filter (where r.unit = 'pcs'), 0) as approved_request_pieces
    from public.crop_requests r
   where r.status = 'approved'
   group by r.crop_id
),
linked_sales_totals as (
  select h.crop_id,
         coalesce(sum(case when s.unit = 'kg' then s.quantity * 1000 else s.quantity end)
           filter (where s.unit in ('kg', 'g')), 0) as linked_sales_grams,
         coalesce(sum(s.quantity) filter (where s.unit = 'pcs'), 0) as linked_sales_pieces
    from public.sales_records s
    join public.harvest_records h on h.id = s.harvest_id
   where s.harvest_id is not null
   group by h.crop_id
)
select c.id as crop_id,
       c.name as crop_name,
       cc.name as category_name,
       c.is_active,
       unit_group.stock_type,
       case unit_group.stock_type when 'weight' then coalesce(h.harvested_grams, 0)
                                  else coalesce(h.harvested_pieces, 0) end as harvested_quantity,
       case unit_group.stock_type when 'weight' then coalesce(r.approved_request_grams, 0)
                                  else coalesce(r.approved_request_pieces, 0) end as approved_request_quantity,
       case unit_group.stock_type when 'weight' then coalesce(s.linked_sales_grams, 0)
                                  else coalesce(s.linked_sales_pieces, 0) end as linked_sales_quantity,
       case unit_group.stock_type
         when 'weight' then coalesce(h.harvested_grams, 0)
                          - coalesce(r.approved_request_grams, 0)
                          - coalesce(s.linked_sales_grams, 0)
         else coalesce(h.harvested_pieces, 0)
              - coalesce(r.approved_request_pieces, 0)
              - coalesce(s.linked_sales_pieces, 0)
       end as available_quantity
  from public.crops c
  join public.crop_categories cc on cc.id = c.category_id
  cross join (values ('weight'::text), ('pieces'::text)) as unit_group(stock_type)
  left join harvest_totals h on h.crop_id = c.id
  left join request_totals r on r.crop_id = c.id
  left join linked_sales_totals s on s.crop_id = c.id;

grant select on public.crop_stock to authenticated;

create table public.crop_stock_movements (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null unique references public.crop_requests (id) on delete restrict,
  crop_id       uuid not null references public.crops (id) on delete restrict,
  quantity      numeric(12,3) not null check (quantity > 0),
  unit          public.quantity_unit not null,
  base_quantity numeric(15,3) not null check (base_quantity > 0),
  recorded_by   uuid not null references public.profiles (id) on delete restrict,
  recorded_at   timestamptz not null default now()
);

create index crop_stock_movements_crop_recorded_idx
  on public.crop_stock_movements (crop_id, recorded_at desc);

create function private.forbid_crop_stock_movement_mutation() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception using errcode = '42501', message = 'CROP_STOCK_MOVEMENTS_ARE_APPEND_ONLY';
end;
$$;
revoke all on function private.forbid_crop_stock_movement_mutation() from public, anon, authenticated;

create trigger crop_stock_movements_append_only
  before update or delete on public.crop_stock_movements
  for each row execute function private.forbid_crop_stock_movement_mutation();

alter table public.crop_stock_movements enable row level security;
revoke all on public.crop_stock_movements from anon, authenticated;
grant select on public.crop_stock_movements to authenticated;
grant all on public.crop_stock_movements to service_role;
create policy crop_stock_movements_select on public.crop_stock_movements for select to authenticated
  using ((select private.is_active_user()));

create or replace function public.review_crop_request(
  p_request_id uuid,
  p_status public.crop_request_status
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request record;
  v_stock_type text;
  v_available numeric(15,3);
  v_base_quantity numeric(15,3);
begin
  if auth.uid() is null or not private.is_gm() then
    raise exception using errcode = 'HG403', message = 'FORBIDDEN';
  end if;

  if p_status is null or p_status not in ('approved', 'rejected') then
    raise exception using errcode = 'HG400', message = 'INVALID_REVIEW_STATUS';
  end if;

  select r.id, r.crop_id, r.quantity, r.unit, r.status
    into v_request
    from public.crop_requests r
   where r.id = p_request_id
   for update;
  if not found then
    raise exception using errcode = 'HG404', message = 'REQUEST_NOT_FOUND';
  end if;
  if v_request.status <> 'pending' then
    raise exception using errcode = 'HG409', message = 'ALREADY_REVIEWED';
  end if;

  if p_status = 'approved' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('harvestgo-crop-stock:' || v_request.crop_id::text, 0)
    );

    if not exists (
      select 1 from public.crops c where c.id = v_request.crop_id and c.is_active
    ) then
      raise exception using errcode = 'HG404', message = 'CROP_NOT_FOUND_OR_INACTIVE';
    end if;

    v_stock_type := case when v_request.unit = 'pcs' then 'pieces' else 'weight' end;
    v_base_quantity := case
      when v_request.unit = 'kg' then v_request.quantity * 1000
      else v_request.quantity
    end;

    select s.available_quantity
      into v_available
      from public.crop_stock s
     where s.crop_id = v_request.crop_id and s.stock_type = v_stock_type;
    if not found or v_available < v_base_quantity then
      raise exception using errcode = 'HG422', message = 'INSUFFICIENT_CROP_STOCK';
    end if;

    insert into public.crop_stock_movements
      (request_id, crop_id, quantity, unit, base_quantity, recorded_by)
    values
      (v_request.id, v_request.crop_id, v_request.quantity, v_request.unit, v_base_quantity, auth.uid());
  end if;

  update public.crop_requests
     set status = p_status,
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = v_request.id;
  return v_request.id;
end;
$$;

revoke all on function public.review_crop_request(uuid, public.crop_request_status) from public, anon;
grant execute on function public.review_crop_request(uuid, public.crop_request_status) to authenticated;
