create type public.crop_request_status as enum ('pending', 'approved', 'rejected');

create table public.crop_requests (
  id           uuid primary key default gen_random_uuid(),
  crop_id      uuid not null references public.crops (id),
  quantity     numeric(12,3) not null check (quantity > 0),
  unit         public.quantity_unit not null,
  status       public.crop_request_status not null default 'pending',
  reason       text check (char_length(reason) <= 500),
  requested_by uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  reviewed_by  uuid references public.profiles (id) on delete restrict,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status <> 'pending' and reviewed_by is not null and reviewed_at is not null)
  )
);

create table public.farm_supplies (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null check (char_length(btrim(name)) between 1 and 100),
  quantity            numeric(12,3) not null default 0 check (quantity >= 0),
  unit                text not null check (char_length(btrim(unit)) between 1 and 30),
  low_stock_threshold numeric(12,3) not null default 0 check (low_stock_threshold >= 0),
  is_active           boolean not null default true,
  created_by          uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  updated_by          uuid references public.profiles (id) on delete restrict,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table public.farm_supply_movements (
  id            uuid primary key default gen_random_uuid(),
  supply_id     uuid not null references public.farm_supplies (id) on delete restrict,
  movement_type text not null check (movement_type in ('restock', 'usage')),
  quantity      numeric(12,3) not null check (quantity > 0),
  quantity_after numeric(12,3) not null check (quantity_after >= 0),
  movement_date date not null default current_date,
  reason        text check (char_length(reason) <= 300),
  recorded_by   uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  recorded_at   timestamptz not null default now()
);

create index crop_requests_status_created_idx on public.crop_requests (status, created_at desc);
create index farm_supplies_active_name_idx on public.farm_supplies (is_active, name);
create unique index farm_supplies_active_name_uq on public.farm_supplies (lower(btrim(name))) where is_active;
create index farm_supply_movements_date_idx on public.farm_supply_movements (movement_date desc);
create index farm_supply_movements_supply_idx on public.farm_supply_movements (supply_id, recorded_at desc);

create trigger crop_requests_set_updated_at before update on public.crop_requests
  for each row execute function private.set_updated_at();
create trigger farm_supplies_set_updated_at before update on public.farm_supplies
  for each row execute function private.set_updated_at();

alter table public.crop_requests enable row level security;
alter table public.farm_supplies enable row level security;
alter table public.farm_supply_movements enable row level security;

revoke all on public.crop_requests, public.farm_supplies, public.farm_supply_movements from anon;
grant select on public.crop_requests to authenticated;
grant insert (crop_id, quantity, unit, reason, requested_by) on public.crop_requests to authenticated;
grant update (status, reviewed_by, reviewed_at) on public.crop_requests to authenticated;
grant select on public.farm_supplies to authenticated;
grant insert (name, unit, low_stock_threshold, created_by) on public.farm_supplies to authenticated;
grant update (name, unit, low_stock_threshold, is_active, updated_by) on public.farm_supplies to authenticated;
grant select on public.farm_supply_movements to authenticated;
grant all on public.crop_requests, public.farm_supplies, public.farm_supply_movements to service_role;

create policy crop_requests_select on public.crop_requests for select to authenticated
  using ((select private.is_active_user()));
create policy crop_requests_insert on public.crop_requests for insert to authenticated
  with check ((select private.is_active_user()) and requested_by = (select auth.uid()) and status = 'pending');
create policy crop_requests_update on public.crop_requests for update to authenticated
  using ((select private.is_gm()) and status = 'pending')
  with check ((select private.is_gm()) and reviewed_by = (select auth.uid()) and status <> 'pending');

create policy farm_supplies_select on public.farm_supplies for select to authenticated
  using ((select private.is_active_user()));
create policy farm_supplies_insert on public.farm_supplies for insert to authenticated
  with check ((select private.is_gm()) and created_by = (select auth.uid()));
create policy farm_supplies_update on public.farm_supplies for update to authenticated
  using ((select private.is_gm())) with check ((select private.is_gm()));
create policy farm_supply_movements_select on public.farm_supply_movements for select to authenticated
  using ((select private.is_active_user()));

create or replace function public.record_farm_supply_movement(
  p_supply_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_movement_date date,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current numeric(12,3);
  v_after numeric(12,3);
  v_id uuid;
begin
  if not private.is_active_user() then
    raise exception using errcode = '42501', message = 'USER_NOT_ACTIVE';
  end if;
  if p_movement_type is null or p_movement_type not in ('restock', 'usage')
     or p_quantity is null or p_quantity <= 0 or p_quantity > 999999.999
     or p_quantity <> round(p_quantity, 3)
     or p_movement_date is null or p_movement_date > (now() at time zone 'Asia/Manila')::date
     or char_length(coalesce(p_reason, '')) > 300 then
    raise exception using errcode = '22023', message = 'INVALID_MOVEMENT';
  end if;

  select s.quantity into v_current
  from public.farm_supplies s
  where s.id = p_supply_id and s.is_active
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'SUPPLY_NOT_FOUND';
  end if;

  v_after := case when p_movement_type = 'restock'
    then v_current + p_quantity
    else v_current - p_quantity
  end;
  if v_after < 0 then
    raise exception using errcode = '22023', message = 'INSUFFICIENT_STOCK';
  end if;

  update public.farm_supplies
  set quantity = v_after, updated_by = auth.uid()
  where id = p_supply_id;

  insert into public.farm_supply_movements
    (supply_id, movement_type, quantity, quantity_after, movement_date, reason, recorded_by)
  values
    (p_supply_id, p_movement_type, p_quantity, v_after, p_movement_date, p_reason, auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.record_farm_supply_movement(uuid, text, numeric, date, text) from public, anon;
grant execute on function public.record_farm_supply_movement(uuid, text, numeric, date, text) to authenticated;
