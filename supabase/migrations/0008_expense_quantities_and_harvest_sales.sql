-- Optional purchased quantity for expenses, and traceable raw sales against harvest stock.
alter table public.expenses
  add column quantity numeric(12,3),
  add column unit public.quantity_unit,
  add constraint expenses_quantity_positive check (quantity is null or quantity > 0),
  add constraint expenses_quantity_unit_together check ((quantity is null) = (unit is null));

alter table public.harvest_records
  add column linked_sales_quantity numeric(12,3) not null default 0,
  add constraint harvest_linked_sales_nonnegative check (linked_sales_quantity >= 0),
  add constraint harvest_linked_sales_within_quantity check (linked_sales_quantity <= quantity);

alter table public.sales_records
  add column harvest_id uuid references public.harvest_records (id) on delete set null,
  add constraint linked_sales_are_raw_with_quantity check (
    harvest_id is null or (sale_type = 'raw' and quantity is not null and unit is not null)
  );

create index sales_harvest_idx on public.sales_records (harvest_id) where harvest_id is not null;

create function private.sync_sales_harvest_quantity() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_crop_id uuid;
  v_harvest_quantity numeric(12,3);
  v_unit public.quantity_unit;
begin
  if auth.uid() is null or not private.is_active_user() then
    raise exception using errcode = '42501', message = 'ACTIVE_USER_REQUIRED';
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.harvest_id is not null then
    update public.harvest_records
      set linked_sales_quantity = linked_sales_quantity - old.quantity
      where id = old.harvest_id;
  end if;

  if tg_op <> 'DELETE' and new.harvest_id is not null then
    if new.sale_type <> 'raw' or new.quantity is null or new.unit is null then
      raise exception using errcode = '23514', message = 'LINKED_SALE_REQUIRES_RAW_QUANTITY';
    end if;

    select crop_id, quantity, unit
      into v_crop_id, v_harvest_quantity, v_unit
      from public.harvest_records
      where id = new.harvest_id
      for update;

    if not found then
      raise exception using errcode = '23503', message = 'LINKED_HARVEST_NOT_FOUND';
    end if;
    if new.crop_id <> v_crop_id or new.unit <> v_unit then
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

revoke all on function private.sync_sales_harvest_quantity() from public, anon, authenticated;

create trigger sales_sync_harvest_quantity
  before insert or update of harvest_id, crop_id, sale_type, quantity, unit or delete
  on public.sales_records
  for each row execute function private.sync_sales_harvest_quantity();
