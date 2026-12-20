-- Atomic inventory reservation and payment-confirmed stock deduction.
-- NULL stock_quantity remains unlimited; zero means sold out.
create or replace function public.reserve_enquiry_inventory(p_enquiry_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_reservation_id uuid;
  v_item record;
  v_available integer;
  v_reserved integer;
begin
  if p_enquiry_id is null then raise exception 'Invalid enquiry reference.'; end if;
  perform 1 from public.enquiries where id = p_enquiry_id for update;
  if not found then raise exception 'Enquiry not found.'; end if;

  update public.inventory_reservations set status = 'expired', released_at = now()
   where status = 'reserved' and expires_at <= now();
  update public.inventory_reservations set status = 'released', released_at = now()
   where enquiry_id = p_enquiry_id and status = 'reserved';

  for v_item in
    select product_id, sum(quantity)::integer as quantity
    from (
      select gpi.product_id, gpi.quantity
      from public.gift_package_items gpi join public.gift_packages gp on gp.id = gpi.gift_package_id
      where gp.enquiry_id = p_enquiry_id
      union all
      select gpa.addon_product_id, gpa.quantity
      from public.gift_package_addons gpa join public.gift_packages gp on gp.id = gpa.gift_package_id
      where gp.enquiry_id = p_enquiry_id and gpa.addon_product_id is not null
    ) selected_items
    group by product_id order by product_id
  loop
    perform 1 from public.products where id = v_item.product_id for update;
    if not found then raise exception 'A selected item is no longer available.'; end if;
    select stock_quantity into v_available from public.products where id = v_item.product_id;
    if v_available is not null then
      select coalesce(sum(ri.quantity), 0)::integer into v_reserved
      from public.inventory_reservation_items ri
      join public.inventory_reservations r on r.id = ri.reservation_id
      where ri.product_id = v_item.product_id and r.status = 'reserved' and r.expires_at > now();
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
    from public.gift_package_items gpi join public.gift_packages gp on gp.id = gpi.gift_package_id
    where gp.enquiry_id = p_enquiry_id
    union all
    select gpa.addon_product_id, gpa.quantity
    from public.gift_package_addons gpa join public.gift_packages gp on gp.id = gpa.gift_package_id
    where gp.enquiry_id = p_enquiry_id and gpa.addon_product_id is not null
  ) selected_items group by product_id;

  if not exists (select 1 from public.inventory_reservation_items where reservation_id = v_reservation_id) then
    update public.inventory_reservations set status = 'released', released_at = now() where id = v_reservation_id;
    raise exception 'No stock-tracked catalogue items were found for this enquiry.';
  end if;
  return v_reservation_id;
end;
$$;

create or replace function public.commit_enquiry_inventory(p_reservation_id uuid, p_payment_id uuid default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_reservation public.inventory_reservations%rowtype;
  v_item record;
  v_current integer;
begin
  select * into v_reservation from public.inventory_reservations where id = p_reservation_id for update;
  if not found then raise exception 'Inventory reservation not found.'; end if;
  if v_reservation.status = 'committed' then return true; end if;
  if v_reservation.status <> 'reserved' or v_reservation.expires_at <= now() then
    raise exception 'Inventory reservation is no longer active.';
  end if;
  if p_payment_id is not null and not exists (
    select 1 from public.payments where id = p_payment_id
    and enquiry_id = v_reservation.enquiry_id and status = 'succeeded'
  ) then raise exception 'A verified successful payment is required to commit inventory.'; end if;

  for v_item in
    select product_id, quantity from public.inventory_reservation_items
    where reservation_id = p_reservation_id order by product_id
  loop
    select stock_quantity into v_current from public.products where id = v_item.product_id for update;
    if not found then raise exception 'A reserved catalogue item no longer exists.'; end if;
    if v_current is not null then
      update public.products
      set stock_quantity = stock_quantity - v_item.quantity,
          is_out_of_stock = (stock_quantity - v_item.quantity) <= 0,
          updated_at = now()
      where id = v_item.product_id and stock_quantity >= v_item.quantity;
      if not found then raise exception 'Stock changed before payment confirmation; manual review is required.'; end if;
    end if;
  end loop;

  update public.inventory_reservations
  set status = 'committed', payment_id = coalesce(p_payment_id, payment_id), committed_at = now()
  where id = p_reservation_id;
  return true;
end;
$$;

create or replace function public.release_enquiry_inventory(p_reservation_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.inventory_reservations set status = 'released', released_at = now()
  where id = p_reservation_id and status = 'reserved';
  return found;
end;
$$;

revoke all on function public.reserve_enquiry_inventory(uuid) from public;
revoke all on function public.commit_enquiry_inventory(uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_enquiry_inventory(uuid) from public, anon, authenticated;
grant execute on function public.reserve_enquiry_inventory(uuid) to anon, authenticated;
