-- Farm supply units and thresholds may be intentionally unset.
-- Run only after 0009_crop_stock.sql has been installed.

alter table public.farm_supplies
  alter column unit drop not null,
  alter column low_stock_threshold drop not null,
  alter column low_stock_threshold drop default;

do $$
declare
  v_manager_id uuid;
begin
  select p.id
    into v_manager_id
    from public.profiles p
   where p.role = 'general_manager' and p.is_active
   order by p.created_at
   limit 1;

  if v_manager_id is null then
    raise exception 'An active General Manager profile is required to seed farm supplies.';
  end if;

  insert into public.farm_supplies (name, quantity, unit, low_stock_threshold, created_by)
  select seeds.name, 0, null, null, v_manager_id
    from (values
      ('Seeds'),
      ('Concoction'),
      ('Animal Food'),
      ('Plastic for Mushroom Fruiting Bag'),
      ('Rubberband'),
      ('PVC Ring')
    ) as seeds(name)
   where not exists (
     select 1
       from public.farm_supplies existing
      where pg_catalog.lower(pg_catalog.btrim(existing.name)) =
            pg_catalog.lower(pg_catalog.btrim(seeds.name))
   );
end;
$$;

alter table public.farm_supply_movements
  add column crop_id uuid references public.crops (id) on delete restrict,
  add column expense_id uuid references public.expenses (id) on delete restrict,
  add column adjustment_direction text;

alter table public.farm_supply_movements
  drop constraint if exists farm_supply_movements_movement_type_check,
  add constraint farm_supply_movements_movement_type_check
    check (movement_type in ('restock', 'usage', 'adjustment')),
  add constraint farm_supply_movements_link_type_check
    check (
      (crop_id is null or movement_type = 'usage')
      and (expense_id is null or movement_type = 'restock')
    ),
  add constraint farm_supply_movements_adjustment_direction_check
    check (
      (movement_type = 'adjustment' and adjustment_direction is not null
       and adjustment_direction in ('increase', 'decrease'))
      or (movement_type <> 'adjustment' and adjustment_direction is null)
    );

create index farm_supply_movements_crop_idx
  on public.farm_supply_movements (crop_id, recorded_at desc)
  where crop_id is not null;
create index farm_supply_movements_expense_idx
  on public.farm_supply_movements (expense_id)
  where expense_id is not null;

drop function if exists public.record_farm_supply_movement(uuid, text, numeric, date, text);

create function public.record_farm_supply_movement(
  p_supply_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_movement_date date,
  p_reason text,
  p_crop_id uuid default null,
  p_expense_id uuid default null,
  p_adjustment_direction text default null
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
    raise exception using errcode = 'HG403', message = 'USER_NOT_ACTIVE';
  end if;
  if p_movement_type is null
     or p_movement_type not in ('restock', 'usage', 'adjustment')
     or p_quantity is null or p_quantity <= 0 or p_quantity > 999999.999
     or p_quantity <> round(p_quantity, 3)
     or p_movement_date is null or p_movement_date > (now() at time zone 'Asia/Manila')::date
     or p_reason is null or char_length(pg_catalog.btrim(p_reason)) = 0 or char_length(p_reason) > 300
     or (p_movement_type = 'adjustment'
         and (p_adjustment_direction is null or p_adjustment_direction not in ('increase', 'decrease')))
     or (p_movement_type <> 'adjustment' and p_adjustment_direction is not null)
     or (p_crop_id is not null and p_movement_type <> 'usage')
     or (p_expense_id is not null and p_movement_type <> 'restock') then
    raise exception using errcode = 'HG400', message = 'INVALID_MOVEMENT';
  end if;

  if p_movement_type = 'adjustment' and not private.is_gm() then
    raise exception using errcode = 'HG462', message = 'GM_ADJUSTMENT_REQUIRED';
  end if;

  select s.quantity
    into v_current
    from public.farm_supplies s
   where s.id = p_supply_id and s.is_active
   for update;
  if not found then
    raise exception using errcode = 'HG404', message = 'SUPPLY_NOT_FOUND';
  end if;

  v_after := case
    when p_movement_type = 'restock'
      or (p_movement_type = 'adjustment' and p_adjustment_direction = 'increase')
      then v_current + p_quantity
    else v_current - p_quantity
  end;
  if v_after < 0 then
    raise exception using errcode = 'HG461', message = 'INSUFFICIENT_SUPPLY_STOCK';
  end if;

  update public.farm_supplies
     set quantity = v_after, updated_by = auth.uid()
   where id = p_supply_id;

  insert into public.farm_supply_movements
    (supply_id, movement_type, quantity, quantity_after, movement_date, reason,
     recorded_by, crop_id, expense_id, adjustment_direction)
  values
    (p_supply_id, p_movement_type, p_quantity, v_after, p_movement_date, pg_catalog.btrim(p_reason),
     auth.uid(), p_crop_id, p_expense_id, p_adjustment_direction)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.record_farm_supply_movement(
  uuid, text, numeric, date, text, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.record_farm_supply_movement(
  uuid, text, numeric, date, text, uuid, uuid, text
) to authenticated;
