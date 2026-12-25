alter table public.enquiries
  add column if not exists customer_auth_user_id uuid references auth.users(id) on delete set null,
  add column if not exists discount_percent numeric(5,2) not null default 0,
  add column if not exists discount_amount numeric(12,2) not null default 0;

create index if not exists enquiries_customer_auth_user_id_idx
  on public.enquiries(customer_auth_user_id) where customer_auth_user_id is not null;

create or replace function public.attach_enquiry_customer_account(p_enquiry_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_auth_phone text;
  v_customer_phone text;
begin
  if v_user_id is null then raise exception 'Authentication required.'; end if;
  select regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g')
    into v_auth_phone from auth.users u
    where u.id = v_user_id and u.phone_confirmed_at is not null;
  if v_auth_phone is null or v_auth_phone = '' then raise exception 'A verified mobile number is required.'; end if;
  select regexp_replace(coalesce(c.whatsapp_number, ''), '[^0-9]', '', 'g')
    into v_customer_phone from public.enquiries e join public.customers c on c.id=e.customer_id
    where e.id=p_enquiry_id;
  if v_customer_phone is null or v_customer_phone = '' then raise exception 'Customer record not found.'; end if;
  if length(v_auth_phone)=12 and left(v_auth_phone,2)='91' then v_auth_phone:=right(v_auth_phone,10); end if;
  if length(v_customer_phone)=12 and left(v_customer_phone,2)='91' then v_customer_phone:=right(v_customer_phone,10); end if;
  if v_auth_phone <> v_customer_phone then raise exception 'Verified mobile number does not match checkout contact number.'; end if;
  update public.enquiries set customer_auth_user_id=v_user_id, discount_percent=10, updated_at=now() where id=p_enquiry_id;
  if not found then raise exception 'Enquiry not found.'; end if;
end;
$function$;

revoke all on function public.attach_enquiry_customer_account(uuid) from public;
revoke all on function public.attach_enquiry_customer_account(uuid) from anon;
grant execute on function public.attach_enquiry_customer_account(uuid) to authenticated;

create or replace function public.get_cashfree_checkout_context(p_enquiry_id uuid)
returns table(amount numeric, customer_name text, customer_phone text, customer_email text)
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  v_amount numeric(12,2);
  v_discount numeric(12,2) := 0;
begin
  if not exists (select 1 from public.enquiries where id=p_enquiry_id) then raise exception 'Enquiry not found.'; end if;
  if exists (
    select 1 from (
      select gpi.product_id, sum(gpi.quantity)::integer as required_quantity
      from public.gift_package_items gpi join public.gift_packages gp on gp.id=gpi.gift_package_id
      where gp.enquiry_id=p_enquiry_id and gp.hamper_type='custom' and gpi.product_id is not null group by gpi.product_id
      union all
      select gpa.addon_product_id, sum(gpa.quantity)::integer
      from public.gift_package_addons gpa join public.gift_packages gp on gp.id=gpa.gift_package_id
      where gp.enquiry_id=p_enquiry_id and gp.hamper_type='custom' and gpa.addon_product_id is not null group by gpa.addon_product_id
      union all
      select chc.product_id, sum(chc.quantity)::integer
      from public.gift_packages gp join public.curated_hamper_components chc on chc.curated_hamper_id=gp.curated_hamper_id
      where gp.enquiry_id=p_enquiry_id and gp.hamper_type='curated' group by chc.product_id
    ) demand left join public.products p on p.id=demand.product_id
    group by demand.product_id,p.id,p.stock_quantity,p.is_out_of_stock
    having p.id is null or p.is_out_of_stock or (p.stock_quantity is not null and p.stock_quantity < sum(demand.required_quantity))
  ) then raise exception 'One or more items in this hamper are out of stock or have insufficient stock. Please update the hamper before payment.'; end if;

  select (
    coalesce((select sum((case when p.sale_price is not null and p.sale_price>0 and p.sale_price<coalesce(p.price,gpi.unit_price_snapshot) then p.sale_price else gpi.unit_price_snapshot end)*gpi.quantity)
      from public.gift_package_items gpi join public.gift_packages gp on gp.id=gpi.gift_package_id left join public.products p on p.id=gpi.product_id where gp.enquiry_id=p_enquiry_id and gp.hamper_type='custom'),0)
    + coalesce((select sum((case when p.sale_price is not null and p.sale_price>0 and p.sale_price<coalesce(p.price,gpa.unit_price_snapshot) then p.sale_price else gpa.unit_price_snapshot end)*gpa.quantity)
      from public.gift_package_addons gpa join public.gift_packages gp on gp.id=gpa.gift_package_id left join public.products p on p.id=gpa.addon_product_id where gp.enquiry_id=p_enquiry_id and gp.hamper_type='custom' and gpa.unit_price_snapshot is not null),0)
    + coalesce((select sum(case when ch.sale_price is not null and ch.sale_price>0 and ch.sale_price<coalesce(ch.price,gp.hamper_price_snapshot) then ch.sale_price else gp.hamper_price_snapshot end)
      from public.gift_packages gp left join public.curated_hampers ch on ch.id=gp.curated_hamper_id where gp.enquiry_id=p_enquiry_id and gp.hamper_type='curated'),0)
  )::numeric(12,2) into v_amount;

  update public.enquiries e
  set discount_percent=case when e.customer_auth_user_id is not null and exists (
        select 1 from auth.users u join public.customers c on c.id=e.customer_id
        where u.id=e.customer_auth_user_id and u.phone_confirmed_at is not null
          and (case when length(regexp_replace(coalesce(u.phone,''),'[^0-9]','','g'))=12 and left(regexp_replace(coalesce(u.phone,''),'[^0-9]','','g'),2)='91' then right(regexp_replace(coalesce(u.phone,''),'[^0-9]','','g'),10) else regexp_replace(coalesce(u.phone,''),'[^0-9]','','g') end)
            = (case when length(regexp_replace(coalesce(c.whatsapp_number,''),'[^0-9]','','g'))=12 and left(regexp_replace(coalesce(c.whatsapp_number,''),'[^0-9]','','g'),2)='91' then right(regexp_replace(coalesce(c.whatsapp_number,''),'[^0-9]','','g'),10) else regexp_replace(coalesce(c.whatsapp_number,''),'[^0-9]','','g') end)
      ) then 10 else 0 end,
      discount_amount=case when e.customer_auth_user_id is not null and exists (
        select 1 from auth.users u join public.customers c on c.id=e.customer_id
        where u.id=e.customer_auth_user_id and u.phone_confirmed_at is not null
          and (case when length(regexp_replace(coalesce(u.phone,''),'[^0-9]','','g'))=12 and left(regexp_replace(coalesce(u.phone,''),'[^0-9]','','g'),2)='91' then right(regexp_replace(coalesce(u.phone,''),'[^0-9]','','g'),10) else regexp_replace(coalesce(u.phone,''),'[^0-9]','','g') end)
            = (case when length(regexp_replace(coalesce(c.whatsapp_number,''),'[^0-9]','','g'))=12 and left(regexp_replace(coalesce(c.whatsapp_number,''),'[^0-9]','','g'),2)='91' then right(regexp_replace(coalesce(c.whatsapp_number,''),'[^0-9]','','g'),10) else regexp_replace(coalesce(c.whatsapp_number,''),'[^0-9]','','g') end)
      ) then round(v_amount*0.10,2) else 0 end
  where e.id=p_enquiry_id returning e.discount_amount into v_discount;

  v_amount:=greatest(0,v_amount-coalesce(v_discount,0));
  return query select v_amount,c.full_name,c.whatsapp_number,c.email
    from public.enquiries e left join public.customers c on c.id=e.customer_id where e.id=p_enquiry_id;
end;
$function$;
