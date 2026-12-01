-- Requires migration 0006 to be manually installed first.
-- Null inventory values mean that stock is not tracked for the crop.
alter table public.crops
  add column available_quantity numeric(12,3),
  add column inventory_unit public.quantity_unit,
  add constraint crops_inventory_quantity_check
    check (available_quantity is null or available_quantity between 0 and 999999.999),
  add constraint crops_inventory_unit_pair_check
    check ((available_quantity is null) = (inventory_unit is null));

-- A manager approval and its stock deduction commit or roll back together.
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
  v_available numeric(12,3);
  v_inventory_unit public.quantity_unit;
begin
  if auth.uid() is null or not private.is_gm() then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if p_status not in ('approved', 'rejected') then
    raise exception using message = 'INVALID_REVIEW_STATUS';
  end if;

  select r.id, r.crop_id, r.quantity, r.unit, r.status
    into v_request
    from public.crop_requests r
   where r.id = p_request_id
   for update;
  if not found then
    raise exception using message = 'REQUEST_NOT_FOUND';
  end if;
  if v_request.status <> 'pending' then
    raise exception using message = 'ALREADY_REVIEWED';
  end if;

  if p_status = 'approved' then
    select c.available_quantity, c.inventory_unit
      into v_available, v_inventory_unit
      from public.crops c
     where c.id = v_request.crop_id and c.is_active
     for update;
    if not found then
      raise exception using message = 'CROP_NOT_FOUND_OR_INACTIVE';
    end if;
    if v_available is null or v_inventory_unit is null then
      raise exception using message = 'CROP_STOCK_NOT_TRACKED';
    end if;
    if v_inventory_unit <> v_request.unit then
      raise exception using message = 'CROP_STOCK_UNIT_MISMATCH';
    end if;
    if v_available < v_request.quantity then
      raise exception using message = 'INSUFFICIENT_CROP_STOCK';
    end if;

    update public.crops
       set available_quantity = v_available - v_request.quantity,
           updated_at = now()
     where id = v_request.crop_id;
  end if;

  update public.crop_requests
     set status = p_status,
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = v_request.id;
  return v_request.id;
end;
$$;

revoke all on function public.review_crop_request(uuid, public.crop_request_status) from public;
revoke all on function public.review_crop_request(uuid, public.crop_request_status) from anon;
grant execute on function public.review_crop_request(uuid, public.crop_request_status) to authenticated;
