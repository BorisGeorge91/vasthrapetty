-- Fix stock validation grouping in Cashfree checkout context.
create or replace function public.get_cashfree_checkout_context(p_enquiry_id uuid)
returns table(amount numeric, customer_name text, customer_phone text, customer_email text)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_amount numeric(12,2);
begin
  if not exists (select 1 from public.enquiries where id = p_enquiry_id) then
    raise exception 'Enquiry not found.';
  end if;

  if exists (
    select 1
    from (
      select gpi.product_id, sum(gpi.quantity)::integer as required_quantity
      from public.gift_package_items gpi
      join public.gift_packages gp on gp.id = gpi.gift_package_id
      where gp.enquiry_id = p_enquiry_id and gp.hamper_type = 'custom' and gpi.product_id is not null
      group by gpi.product_id
      union all
      select gpa.addon_product_id, sum(gpa.quantity)::integer
      from public.gift_package_addons gpa
      join public.gift_packages gp on gp.id = gpa.gift_package_id
      where gp.enquiry_id = p_enquiry_id and gp.hamper_type = 'custom' and gpa.addon_product_id is not null
      group by gpa.addon_product_id
      union all
      select chc.product_id, sum(chc.quantity)::integer
      from public.gift_packages gp
      join public.curated_hamper_components chc on chc.curated_hamper_id = gp.curated_hamper_id
      where gp.enquiry_id = p_enquiry_id and gp.hamper_type = 'curated'
      group by chc.product_id
    ) demand
    left join public.products p on p.id = demand.product_id
    group by demand.product_id, p.id, p.stock_quantity, p.is_out_of_stock
    having p.id is null or p.is_out_of_stock
      or (p.stock_quantity is not null and p.stock_quantity < sum(demand.required_quantity))
  ) then
    raise exception 'One or more items in this hamper are out of stock or have insufficient stock. Please update the hamper before payment.';
  end if;

  select (
    coalesce((
      select sum(
        (case
          when p.sale_price is not null and p.sale_price > 0
            and p.sale_price < coalesce(p.price, gpi.unit_price_snapshot)
          then p.sale_price else gpi.unit_price_snapshot end) * gpi.quantity
      )
      from public.gift_package_items gpi
      join public.gift_packages gp on gp.id = gpi.gift_package_id
      left join public.products p on p.id = gpi.product_id
      where gp.enquiry_id = p_enquiry_id and gp.hamper_type = 'custom'
    ), 0)
    +
    coalesce((
      select sum(
        (case
          when p.sale_price is not null and p.sale_price > 0
            and p.sale_price < coalesce(p.price, gpa.unit_price_snapshot)
          then p.sale_price else gpa.unit_price_snapshot end) * gpa.quantity
      )
      from public.gift_package_addons gpa
      join public.gift_packages gp on gp.id = gpa.gift_package_id
      left join public.products p on p.id = gpa.addon_product_id
      where gp.enquiry_id = p_enquiry_id and gp.hamper_type = 'custom'
        and gpa.unit_price_snapshot is not null
    ), 0)
    +
    coalesce((
      select sum(
        case
          when ch.sale_price is not null and ch.sale_price > 0
            and ch.sale_price < coalesce(ch.price, gp.hamper_price_snapshot)
          then ch.sale_price else gp.hamper_price_snapshot end
      )
      from public.gift_packages gp
      left join public.curated_hampers ch on ch.id = gp.curated_hamper_id
      where gp.enquiry_id = p_enquiry_id and gp.hamper_type = 'curated'
    ), 0)
  )::numeric(12,2) into v_amount;

  return query
  select v_amount, c.full_name, c.whatsapp_number, c.email
  from public.enquiries e
  left join public.customers c on c.id = e.customer_id
  where e.id = p_enquiry_id;
end;
$function$;

revoke all on function public.get_cashfree_checkout_context(uuid) from public, anon, authenticated;
grant execute on function public.get_cashfree_checkout_context(uuid) to service_role;
