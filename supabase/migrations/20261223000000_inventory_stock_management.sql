-- Inventory stock management for products and add-ons.
-- Stock is decremented only after a verified Cashfree success update.
-- The ledger is unique per enquiry to make repeated webhooks/verify calls idempotent.

create table if not exists public.inventory_deductions (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  enquiry_id uuid not null references public.enquiries(id) on delete restrict,
  status text not null check (status in ('deducted', 'needs_review')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint inventory_deductions_payment_id_key unique (payment_id),
  constraint inventory_deductions_enquiry_id_key unique (enquiry_id)
);

alter table public.inventory_deductions enable row level security;
revoke all on public.inventory_deductions from anon, authenticated;
grant all on public.inventory_deductions to service_role;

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

  -- Reject checkout when any saved package component is unavailable.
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
    group by demand.product_id, p.stock_quantity, p.is_out_of_stock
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
          then p.sale_price
          else gpi.unit_price_snapshot
        end) * gpi.quantity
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
          then p.sale_price
          else gpa.unit_price_snapshot
        end) * gpa.quantity
      )
      from public.gift_package_addons gpa
      join public.gift_packages gp on gp.id = gpa.gift_package_id
      left join public.products p on p.id = gpa.addon_product_id
      where gp.enquiry_id = p_enquiry_id
        and gp.hamper_type = 'custom'
        and gpa.unit_price_snapshot is not null
    ), 0)
    +
    coalesce((
      select sum(
        case
          when ch.sale_price is not null and ch.sale_price > 0
            and ch.sale_price < coalesce(ch.price, gp.hamper_price_snapshot)
          then ch.sale_price
          else gp.hamper_price_snapshot
        end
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

create or replace function public.record_cashfree_payment_update(
  p_order_id text,
  p_payment_id text,
  p_status text,
  p_signature_verified boolean
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_payment_id uuid;
  v_enquiry_id uuid;
  v_current_status text;
  v_demand jsonb;
  v_shortages jsonb;
begin
  if p_signature_verified is distinct from true then
    raise exception 'Cashfree payment update was not verified.';
  end if;
  if p_status not in ('succeeded', 'failed', 'pending') then
    raise exception 'Invalid Cashfree payment status.';
  end if;

  select id, enquiry_id, status
    into v_payment_id, v_enquiry_id, v_current_status
  from public.payments
  where provider = 'cashfree' and provider_order_id = p_order_id
  for update;

  if not found then
    raise exception 'Cashfree payment record not found.';
  end if;

  -- A late pending/failed notification must never downgrade a confirmed payment.
  if v_current_status = 'succeeded' then
    p_status := 'succeeded';
  end if;

  perform id from public.enquiries where id = v_enquiry_id for update;

  update public.payments
  set status = p_status,
      provider_payment_id = coalesce(nullif(p_payment_id, ''), provider_payment_id),
      provider_signature_verified = true,
      paid_at = case when p_status = 'succeeded' then coalesce(paid_at, now()) else paid_at end,
      updated_at = now()
  where id = v_payment_id;

  if p_status = 'succeeded' then
    update public.enquiries
    set order_stage = 'payment_received',
        updated_at = now()
    where id = v_enquiry_id;

    -- The unique enquiry key prevents a second successful payment attempt from
    -- deducting the same physical order twice.
    if not exists (select 1 from public.inventory_deductions where enquiry_id = v_enquiry_id) then
      with demand_rows as (
        select gpi.product_id, sum(gpi.quantity)::integer as required_quantity
        from public.gift_package_items gpi
        join public.gift_packages gp on gp.id = gpi.gift_package_id
        where gp.enquiry_id = v_enquiry_id and gp.hamper_type = 'custom' and gpi.product_id is not null
        group by gpi.product_id
        union all
        select gpa.addon_product_id, sum(gpa.quantity)::integer
        from public.gift_package_addons gpa
        join public.gift_packages gp on gp.id = gpa.gift_package_id
        where gp.enquiry_id = v_enquiry_id and gp.hamper_type = 'custom' and gpa.addon_product_id is not null
        group by gpa.addon_product_id
        union all
        select chc.product_id, sum(chc.quantity)::integer
        from public.gift_packages gp
        join public.curated_hamper_components chc on chc.curated_hamper_id = gp.curated_hamper_id
        where gp.enquiry_id = v_enquiry_id and gp.hamper_type = 'curated'
        group by chc.product_id
      ),
      demand as (
        select product_id, sum(required_quantity)::integer as required_quantity
        from demand_rows group by product_id
      )
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', d.product_id,
        'required_quantity', d.required_quantity,
        'available_quantity', p.stock_quantity
      )), '[]'::jsonb)
      into v_demand
      from demand d left join public.products p on p.id = d.product_id;

      -- Lock all affected stock rows in a stable order before checking/updating.
      perform p.id
      from public.products p
      where p.id in (select x.product_id from (
        select gpi.product_id from public.gift_package_items gpi join public.gift_packages gp on gp.id=gpi.gift_package_id where gp.enquiry_id=v_enquiry_id and gp.hamper_type='custom' and gpi.product_id is not null
        union
        select gpa.addon_product_id from public.gift_package_addons gpa join public.gift_packages gp on gp.id=gpa.gift_package_id where gp.enquiry_id=v_enquiry_id and gp.hamper_type='custom' and gpa.addon_product_id is not null
        union
        select chc.product_id from public.gift_packages gp join public.curated_hamper_components chc on chc.curated_hamper_id=gp.curated_hamper_id where gp.enquiry_id=v_enquiry_id and gp.hamper_type='curated'
      ) x)
      order by p.id
      for update;

      with demand_rows as (
        select gpi.product_id, sum(gpi.quantity)::integer as required_quantity
        from public.gift_package_items gpi join public.gift_packages gp on gp.id=gpi.gift_package_id
        where gp.enquiry_id=v_enquiry_id and gp.hamper_type='custom' and gpi.product_id is not null group by gpi.product_id
        union all
        select gpa.addon_product_id, sum(gpa.quantity)::integer
        from public.gift_package_addons gpa join public.gift_packages gp on gp.id=gpa.gift_package_id
        where gp.enquiry_id=v_enquiry_id and gp.hamper_type='custom' and gpa.addon_product_id is not null group by gpa.addon_product_id
        union all
        select chc.product_id, sum(chc.quantity)::integer
        from public.gift_packages gp join public.curated_hamper_components chc on chc.curated_hamper_id=gp.curated_hamper_id
        where gp.enquiry_id=v_enquiry_id and gp.hamper_type='curated' group by chc.product_id
      ),
      demand as (
        select product_id, sum(required_quantity)::integer as required_quantity
        from demand_rows group by product_id
      )
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', d.product_id,
        'required_quantity', d.required_quantity,
        'available_quantity', p.stock_quantity,
        'reason', case when p.id is null then 'missing_product'
          when p.is_out_of_stock then 'marked_out_of_stock'
          else 'insufficient_quantity' end
      )), '[]'::jsonb)
      into v_shortages
      from demand d
      left join public.products p on p.id=d.product_id
      where p.id is null or p.is_out_of_stock
        or (p.stock_quantity is not null and p.stock_quantity < d.required_quantity);

      if coalesce(jsonb_array_length(v_shortages), 0) = 0 then
        with demand_rows as (
          select gpi.product_id, sum(gpi.quantity)::integer as required_quantity
          from public.gift_package_items gpi join public.gift_packages gp on gp.id=gpi.gift_package_id
          where gp.enquiry_id=v_enquiry_id and gp.hamper_type='custom' and gpi.product_id is not null group by gpi.product_id
          union all
          select gpa.addon_product_id, sum(gpa.quantity)::integer
          from public.gift_package_addons gpa join public.gift_packages gp on gp.id=gpa.gift_package_id
          where gp.enquiry_id=v_enquiry_id and gp.hamper_type='custom' and gpa.addon_product_id is not null group by gpa.addon_product_id
          union all
          select chc.product_id, sum(chc.quantity)::integer
          from public.gift_packages gp join public.curated_hamper_components chc on chc.curated_hamper_id=gp.curated_hamper_id
          where gp.enquiry_id=v_enquiry_id and gp.hamper_type='curated' group by chc.product_id
        ),
        demand as (
          select product_id, sum(required_quantity)::integer as required_quantity
          from demand_rows group by product_id
        )
        update public.products p
        set stock_quantity = p.stock_quantity - d.required_quantity,
            is_out_of_stock = (p.stock_quantity - d.required_quantity) <= 0,
            updated_at = now()
        from demand d
        where p.id=d.product_id and p.stock_quantity is not null;
        insert into public.inventory_deductions(payment_id,enquiry_id,status,details)
        values (v_payment_id,v_enquiry_id,'deducted',jsonb_build_object('items',v_demand));
      else
        insert into public.inventory_deductions(payment_id,enquiry_id,status,details)
        values (v_payment_id,v_enquiry_id,'needs_review',jsonb_build_object('items',v_demand,'shortages',v_shortages));
      end if;
    end if;
  end if;
end;
$function$;

revoke all on function public.get_cashfree_checkout_context(uuid) from public, anon, authenticated;
grant execute on function public.get_cashfree_checkout_context(uuid) to service_role;
revoke all on function public.record_cashfree_payment_update(text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.record_cashfree_payment_update(text,text,text,boolean) to service_role;
