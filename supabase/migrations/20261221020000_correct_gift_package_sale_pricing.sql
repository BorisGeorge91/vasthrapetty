-- Persist catalogue sale prices (when configured) in gift-package snapshots.
-- Also prevent package mutation after a successful payment or terminal order state.

create or replace function public.save_enquiry_gift_packages(p_enquiry_id uuid, p_packages jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_package jsonb;
  v_item jsonb;
  v_addon jsonb;
  v_component record;
  v_package_id uuid;
  v_product_id uuid;
  v_product_name text;
  v_product_price numeric(12,2);
  v_hamper_id uuid;
  v_hamper_name text;
  v_hamper_price numeric(12,2);
  v_type text;
  v_number integer := 0;
  v_qty integer;
  v_addon_id uuid;
  v_addon_name text;
  v_addon_price numeric(12,2);
begin
  if p_packages is null or jsonb_typeof(p_packages) <> 'array' or jsonb_array_length(p_packages) > 20 then
    raise exception 'Invalid gift package list.';
  end if;

  perform 1 from public.enquiries
   where id = p_enquiry_id and order_stage not in ('payment_received', 'cancelled')
   for update;
  if not found then raise exception 'Enquiry not found or no longer editable.'; end if;

  if exists (select 1 from public.payments where enquiry_id = p_enquiry_id and status = 'succeeded') then
    raise exception 'Gift packages cannot be changed after successful payment.';
  end if;

  delete from public.gift_packages where enquiry_id = p_enquiry_id;
  delete from public.enquiry_items where enquiry_id = p_enquiry_id;
  delete from public.enquiry_addons where enquiry_id = p_enquiry_id;

  for v_package in select value from jsonb_array_elements(p_packages) loop
    v_number := v_number + 1;
    v_type := coalesce(nullif(v_package->>'hamperType',''), 'custom');
    if v_type not in ('custom','curated') then raise exception 'Invalid hamper type.'; end if;
    v_hamper_id := null; v_hamper_name := null; v_hamper_price := null;

    if v_type = 'curated' and nullif(v_package->>'curatedHamperId','') is not null then
      v_hamper_id := (v_package->>'curatedHamperId')::uuid;
      select name, coalesce(sale_price, price) into v_hamper_name, v_hamper_price
        from public.curated_hampers where id = v_hamper_id and status = 'published';
      if v_hamper_name is null then raise exception 'This curated hamper is no longer available.'; end if;
    elsif v_type = 'curated' then
      raise exception 'A curated hamper selection is required.';
    end if;

    insert into public.gift_packages(
      enquiry_id,package_number,recipient_name,occasion,delivery_date,delivery_address,delivery_postcode,
      delivery_latitude,delivery_longitude,delivery_instructions,recipient_message,notes,hamper_type,
      curated_hamper_id,hamper_name_snapshot,hamper_price_snapshot
    ) values (
      p_enquiry_id,v_number,nullif(left(trim(coalesce(v_package->>'recipientName','')),160),''),
      nullif(left(trim(coalesce(v_package->>'occasion','')),120),''),nullif(v_package->>'deliveryDate','')::date,
      nullif(left(trim(coalesce(v_package->>'deliveryAddress','')),1200),''),
      nullif(left(trim(coalesce(v_package->>'deliveryPostcode','')),20),''),
      nullif(v_package->>'deliveryLat','')::double precision,nullif(v_package->>'deliveryLon','')::double precision,
      nullif(left(trim(coalesce(v_package->>'deliveryInstructions','')),1200),''),
      nullif(left(trim(coalesce(v_package->>'recipientMessage','')),2000),''),
      nullif(left(trim(coalesce(v_package->>'notes','')),2000),''),v_type,v_hamper_id,v_hamper_name,v_hamper_price
    ) returning id into v_package_id;

    if v_type = 'curated' then
      insert into public.enquiry_items(enquiry_id,product_id,product_name_snapshot,unit_price_snapshot,quantity)
      values(p_enquiry_id,null,v_hamper_name,v_hamper_price,1);

      for v_component in
        select c.component_type,c.product_id,c.quantity,p.name,coalesce(p.sale_price,p.price) as price
          from public.curated_hamper_components c join public.products p on p.id=c.product_id
         where c.curated_hamper_id=v_hamper_id order by c.display_order,c.created_at
      loop
        if v_component.component_type='product' then
          insert into public.gift_package_items(gift_package_id,product_id,product_name_snapshot,unit_price_snapshot,quantity)
          values(v_package_id,v_component.product_id,v_component.name,v_component.price,v_component.quantity);
        else
          insert into public.gift_package_addons(gift_package_id,addon_product_id,addon_name,quantity,unit_price_snapshot)
          values(v_package_id,v_component.product_id,v_component.name,v_component.quantity,v_component.price);
        end if;
      end loop;
    elsif v_type='custom' and jsonb_typeof(v_package->'items')='array' then
      for v_item in select value from jsonb_array_elements(v_package->'items') loop
        v_product_id := nullif(v_item->>'productId','')::uuid;
        if v_product_id is null then continue; end if;
        v_qty := coalesce(nullif(v_item->>'quantity','')::integer,1);
        if v_qty<1 or v_qty>20 then raise exception 'Invalid product quantity.'; end if;
        select name,coalesce(sale_price,price) into v_product_name,v_product_price
          from public.products where id=v_product_id and status='published' and catalogue_type='product';
        if v_product_name is null then raise exception 'A selected product is no longer available.'; end if;
        insert into public.gift_package_items(gift_package_id,product_id,product_name_snapshot,unit_price_snapshot,quantity)
        values(v_package_id,v_product_id,v_product_name,v_product_price,v_qty);
        insert into public.enquiry_items(enquiry_id,product_id,product_name_snapshot,unit_price_snapshot,quantity)
        values(p_enquiry_id,v_product_id,v_product_name,v_product_price,v_qty);
      end loop;
    end if;

    if jsonb_typeof(v_package->'addons')='array' then
      for v_addon in select value from jsonb_array_elements(v_package->'addons') loop
        v_addon_id := nullif(v_addon->>'addonId','')::uuid;
        if v_addon_id is not null then
          select name,coalesce(sale_price,price) into v_addon_name,v_addon_price
            from public.products where id=v_addon_id and status='published' and catalogue_type='addon';
          if v_addon_name is null then raise exception 'A selected add-on is no longer available.'; end if;
          v_qty := coalesce(nullif(v_addon->>'quantity','')::integer,1);
          if v_qty<1 or v_qty>20 then raise exception 'Invalid add-on quantity.'; end if;
          insert into public.gift_package_addons(gift_package_id,addon_product_id,addon_name,quantity,unit_price_snapshot)
          values(v_package_id,v_addon_id,v_addon_name,v_qty,v_addon_price);
          insert into public.enquiry_items(enquiry_id,product_id,product_name_snapshot,unit_price_snapshot,quantity)
          values(p_enquiry_id,v_addon_id,v_addon_name,v_addon_price,v_qty);
          insert into public.enquiry_addons(enquiry_id,addon_name) values(p_enquiry_id,v_addon_name);
        elsif nullif(trim(coalesce(v_addon->>'name','')),'') is not null then
          insert into public.gift_package_addons(gift_package_id,addon_name,quantity)
          values(v_package_id,left(trim(v_addon->>'name'),160),greatest(1,least(20,coalesce((v_addon->>'quantity')::integer,1))));
          insert into public.enquiry_addons(enquiry_id,addon_name)
          values(p_enquiry_id,left(trim(v_addon->>'name'),160));
        end if;
      end loop;
    end if;
  end loop;
end;
$$;
