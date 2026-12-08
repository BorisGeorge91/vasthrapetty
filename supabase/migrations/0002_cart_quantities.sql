alter table public.enquiry_items
  add column if not exists quantity integer not null default 1 check (quantity between 1 and 20);

create or replace function public.submit_enquiry(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_customer_id uuid;
  v_enquiry_id uuid;
  v_product_id uuid;
  v_product_name text;
  v_product_price numeric(12,2);
  v_addon text;
  v_cart_item jsonb;
  v_quantity integer;
  v_delivery_date date;
  v_lat double precision;
  v_lon double precision;
  v_notes text;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or pg_column_size(p_payload) > 30000 then
    raise exception 'Invalid enquiry payload.';
  end if;

  if coalesce(length(p_payload->>'name'),0) > 160
    or coalesce(length(p_payload->>'phone'),0) > 40
    or coalesce(length(p_payload->>'email'),0) > 254
    or coalesce(length(p_payload->>'city'),0) > 1200
    or coalesce(length(p_payload->>'brief'),0) > 3000
    or coalesce(length(p_payload->>'recipientBrief'),0) > 2000
    or coalesce(length(p_payload->>'customNotes'),0) > 2000 then
    raise exception 'One or more enquiry fields exceed the allowed length.';
  end if;

  if p_payload ? 'addons' and jsonb_typeof(p_payload->'addons') <> 'array' then
    raise exception 'Invalid hamper additions.';
  end if;
  if p_payload ? 'cartItems' and jsonb_typeof(p_payload->'cartItems') <> 'array' then
    raise exception 'Invalid shopping bag.';
  end if;
  if jsonb_typeof(p_payload->'cartItems') = 'array' and jsonb_array_length(p_payload->'cartItems') > 20 then
    raise exception 'Too many products in the shopping bag.';
  end if;

  if nullif(p_payload->>'deliveryDate','') is not null then
    v_delivery_date := (p_payload->>'deliveryDate')::date;
  end if;
  if nullif(p_payload->>'deliveryLat','') is not null then
    v_lat := (p_payload->>'deliveryLat')::double precision;
  end if;
  if nullif(p_payload->>'deliveryLon','') is not null then
    v_lon := (p_payload->>'deliveryLon')::double precision;
  end if;
  if v_lat is not null and (v_lat < -90 or v_lat > 90) then raise exception 'Invalid delivery latitude.'; end if;
  if v_lon is not null and (v_lon < -180 or v_lon > 180) then raise exception 'Invalid delivery longitude.'; end if;

  insert into public.customers(full_name, whatsapp_number, email)
  values (nullif(trim(p_payload->>'name'),''), nullif(trim(p_payload->>'phone'),''), nullif(trim(p_payload->>'email'),''))
  returning id into v_customer_id;

  v_notes := concat_ws(E'\n\n',
    case when nullif(trim(p_payload->>'recipientBrief'),'') is not null then 'Recipient preferences: ' || trim(p_payload->>'recipientBrief') end,
    case when nullif(trim(p_payload->>'customNotes'),'') is not null then 'Hamper preferences: ' || trim(p_payload->>'customNotes') end,
    case when nullif(trim(p_payload->>'brief'),'') is not null then 'Additional notes: ' || trim(p_payload->>'brief') end
  );

  insert into public.enquiries(
    customer_id, occasion, budget, delivery_date, delivery_address, delivery_postcode,
    delivery_latitude, delivery_longitude, custom_hamper, notes, original_form_payload
  ) values (
    v_customer_id,
    nullif(trim(p_payload->>'occasion'),''),
    nullif(trim(p_payload->>'budget'),''),
    v_delivery_date,
    nullif(trim(p_payload->>'city'),''),
    nullif(trim(p_payload->>'pin'),''),
    v_lat, v_lon,
    coalesce((jsonb_typeof(p_payload->'addons') = 'array' and jsonb_array_length(p_payload->'addons') > 0), false)
      or nullif(trim(p_payload->>'customNotes'),'') is not null,
    nullif(v_notes,''),
    p_payload
  ) returning id into v_enquiry_id;

  if jsonb_typeof(p_payload->'cartItems') = 'array' and jsonb_array_length(p_payload->'cartItems') > 0 then
    for v_cart_item in select value from jsonb_array_elements(p_payload->'cartItems') loop
      v_product_id := (v_cart_item->>'productId')::uuid;
      v_quantity := (v_cart_item->>'quantity')::integer;
      if v_quantity < 1 or v_quantity > 20 then raise exception 'Invalid product quantity.'; end if;
      select name, price into v_product_name, v_product_price
        from public.products where id = v_product_id and status = 'published';
      if v_product_name is null then raise exception 'A product in your shopping bag is no longer available.'; end if;
      insert into public.enquiry_items(enquiry_id, product_id, product_name_snapshot, unit_price_snapshot, quantity)
      values (v_enquiry_id, v_product_id, v_product_name, v_product_price, v_quantity);
    end loop;
  elsif nullif(p_payload->>'selectedProduct','') is not null then
    v_product_id := (p_payload->>'selectedProduct')::uuid;
    select name, price into v_product_name, v_product_price
      from public.products where id = v_product_id and status = 'published';
    if v_product_name is null then raise exception 'Selected hamper is no longer available.'; end if;
    insert into public.enquiry_items(enquiry_id, product_id, product_name_snapshot, unit_price_snapshot, quantity)
    values (v_enquiry_id, v_product_id, v_product_name, v_product_price, 1);
  end if;

  if jsonb_typeof(p_payload->'addons') = 'array' then
    if jsonb_array_length(p_payload->'addons') > 20 then raise exception 'Too many hamper additions selected.'; end if;
    for v_addon in select value from jsonb_array_elements_text(p_payload->'addons') loop
      if length(v_addon) > 160 then raise exception 'An addition name is too long.'; end if;
      insert into public.enquiry_addons(enquiry_id, addon_name) values (v_enquiry_id, v_addon);
    end loop;
  end if;

  insert into public.activity_log(enquiry_id, action, details)
  values (v_enquiry_id, 'customer_enquiry_submitted', jsonb_build_object('source','website'));

  return v_enquiry_id;
end;
$$;
revoke all on function public.submit_enquiry(jsonb) from public;
grant execute on function public.submit_enquiry(jsonb) to anon, authenticated;
