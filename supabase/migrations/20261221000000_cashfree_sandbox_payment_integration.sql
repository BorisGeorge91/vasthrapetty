-- Cashfree sandbox payment records and server-verified payment status.
create unique index if not exists payments_provider_order_unique
  on public.payments(provider, provider_order_id)
  where provider_order_id is not null;

create or replace function public.get_cashfree_checkout_context(p_enquiry_id uuid)
returns table (
  amount numeric(12,2),
  customer_name text,
  customer_phone text,
  customer_email text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_amount numeric(12,2);
begin
  if not exists (select 1 from public.enquiries where id = p_enquiry_id) then
    raise exception 'Enquiry not found.';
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
  select
    v_amount,
    c.full_name,
    c.whatsapp_number,
    c.email
  from public.enquiries e
  left join public.customers c on c.id = e.customer_id
  where e.id = p_enquiry_id;
end;
$$;

create or replace function public.create_cashfree_payment(
  p_enquiry_id uuid,
  p_amount numeric(12,2),
  p_order_id text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_amount numeric(12,2);
  v_payment_id uuid;
begin
  if p_order_id is null or length(p_order_id) < 3 or length(p_order_id) > 45 then
    raise exception 'Invalid Cashfree order reference.';
  end if;

  select amount into v_amount
  from public.get_cashfree_checkout_context(p_enquiry_id);

  if v_amount is null or v_amount <= 0 or p_amount is distinct from v_amount then
    raise exception 'The payment amount does not match the saved order.';
  end if;

  if exists (
    select 1 from public.payments
    where enquiry_id = p_enquiry_id and provider = 'cashfree' and status = 'succeeded'
  ) then
    raise exception 'This enquiry has already been paid.';
  end if;

  insert into public.payments(
    enquiry_id, amount, currency, provider, status, provider_order_id, metadata
  )
  values (
    p_enquiry_id, v_amount, 'INR', 'cashfree', 'pending', p_order_id,
    jsonb_build_object('environment', 'sandbox')
  )
  returning id into v_payment_id;

  return v_payment_id;
end;
$$;

create or replace function public.record_cashfree_payment_update(
  p_order_id text,
  p_payment_id text,
  p_status text,
  p_signature_verified boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_enquiry_id uuid;
begin
  if p_signature_verified is distinct from true then
    raise exception 'Cashfree payment update was not verified.';
  end if;
  if p_status not in ('succeeded', 'failed', 'pending') then
    raise exception 'Invalid Cashfree payment status.';
  end if;

  update public.payments
  set status = p_status,
      provider_payment_id = coalesce(nullif(p_payment_id, ''), provider_payment_id),
      provider_signature_verified = true,
      paid_at = case when p_status = 'succeeded' then coalesce(paid_at, now()) else paid_at end,
      updated_at = now()
  where provider = 'cashfree' and provider_order_id = p_order_id
  returning enquiry_id into v_enquiry_id;

  if not found then
    raise exception 'Cashfree payment record not found.';
  end if;

  if p_status = 'succeeded' then
    update public.enquiries
    set order_stage = 'payment_received',
        updated_at = now()
    where id = v_enquiry_id;
  end if;
end;
$$;

revoke all on function public.get_cashfree_checkout_context(uuid) from public, anon, authenticated;
revoke all on function public.create_cashfree_payment(uuid, numeric, text) from public, anon, authenticated;
revoke all on function public.record_cashfree_payment_update(text, text, text, boolean) from public, anon, authenticated;

grant execute on function public.get_cashfree_checkout_context(uuid) to service_role;
grant execute on function public.create_cashfree_payment(uuid, numeric, text) to service_role;
grant execute on function public.record_cashfree_payment_update(text, text, text, boolean) to service_role;
