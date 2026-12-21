-- Reject reservations for unpublished or explicitly unavailable catalogue items.
-- Keep this operation server-only; the Edge Function invokes it with service_role.
create or replace function public.reserve_enquiry_inventory(p_enquiry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reservation_id uuid;
  v_item record;
  v_available integer;
  v_reserved integer;
  v_status text;
  v_is_out_of_stock boolean;
begin
  if p_enquiry_id is null then
    raise exception 'Invalid enquiry reference.';
  end if;

  perform 1 from public.enquiries where id = p_enquiry_id for update;
  if not found then
    raise exception 'Enquiry not found.';
  end if;

  update public.inventory_reservations
     set status = 'expired', released_at = now()
   where status = 'reserved' and expires_at <= now();

  update public.inventory_reservations
     set status = 'released', released_at = now()
   where enquiry_id = p_enquiry_id and status = 'reserved';

  for v_item in
    select product_id, sum(quantity)::integer as quantity
      from (
        select gpi.product_id, gpi.quantity
          from public.gift_package_items gpi
          join public.gift_packages gp on gp.id = gpi.gift_package_id
         where gp.enquiry_id = p_enquiry_id
        union all
        select gpa.addon_product_id, gpa.quantity
          from public.gift_package_addons gpa
          join public.gift_packages gp on gp.id = gpa.gift_package_id
         where gp.enquiry_id = p_enquiry_id
           and gpa.addon_product_id is not null
      ) selected_items
     group by product_id
     order by product_id
  loop
    select stock_quantity, status, is_out_of_stock
      into v_available, v_status, v_is_out_of_stock
      from public.products
     where id = v_item.product_id
     for update;

    if not found or v_status <> 'published' or coalesce(v_is_out_of_stock, false) then
      raise exception 'A selected item is no longer available.';
    end if;

    if v_available is not null then
      select coalesce(sum(ri.quantity), 0)::integer
        into v_reserved
        from public.inventory_reservation_items ri
        join public.inventory_reservations r on r.id = ri.reservation_id
       where ri.product_id = v_item.product_id
         and r.status = 'reserved'
         and r.expires_at > now();

      if v_available - v_reserved < v_item.quantity then
        raise exception 'Insufficient stock for one or more selected items.';
      end if;
    end if;
  end loop;

  insert into public.inventory_reservations(enquiry_id, status, expires_at)
  values (p_enquiry_id, 'reserved', now() + interval '20 minutes')
  returning id into v_reservation_id;

  insert into public.inventory_reservation_items(reservation_id, product_id, quantity)
  select v_reservation_id, product_id, sum(quantity)::integer
    from (
      select gpi.product_id, gpi.quantity
        from public.gift_package_items gpi
        join public.gift_packages gp on gp.id = gpi.gift_package_id
       where gp.enquiry_id = p_enquiry_id
      union all
      select gpa.addon_product_id, gpa.quantity
        from public.gift_package_addons gpa
        join public.gift_packages gp on gp.id = gpa.gift_package_id
       where gp.enquiry_id = p_enquiry_id
         and gpa.addon_product_id is not null
    ) selected_items
   group by product_id;

  if not exists (
    select 1 from public.inventory_reservation_items
     where reservation_id = v_reservation_id
  ) then
    update public.inventory_reservations
       set status = 'released', released_at = now()
     where id = v_reservation_id;
    raise exception 'No stock-tracked catalogue items were found for this enquiry.';
  end if;

  return v_reservation_id;
end;
$$;

revoke all on function public.reserve_enquiry_inventory(uuid) from public, anon, authenticated;
grant execute on function public.reserve_enquiry_inventory(uuid) to service_role;
