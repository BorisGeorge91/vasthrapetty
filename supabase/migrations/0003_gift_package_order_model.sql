create table if not exists public.gift_packages (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  package_number integer not null check (package_number > 0),
  recipient_name text,
  occasion text,
  delivery_date date,
  delivery_address text,
  delivery_postcode text,
  delivery_latitude double precision,
  delivery_longitude double precision,
  delivery_instructions text,
  recipient_message text,
  notes text,
  created_at timestamptz not null default now(),
  unique (enquiry_id, package_number),
  check (delivery_latitude is null or delivery_latitude between -90 and 90),
  check (delivery_longitude is null or delivery_longitude between -180 and 180)
);
create table if not exists public.gift_package_items (
  id uuid primary key default gen_random_uuid(),
  gift_package_id uuid not null references public.gift_packages(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name_snapshot text not null,
  unit_price_snapshot numeric(12,2) not null check (unit_price_snapshot >= 0),
  quantity integer not null check (quantity between 1 and 20),
  created_at timestamptz not null default now()
);
create table if not exists public.gift_package_addons (
  id uuid primary key default gen_random_uuid(),
  gift_package_id uuid not null references public.gift_packages(id) on delete cascade,
  addon_name text not null check (length(addon_name) between 1 and 160),
  quantity integer not null default 1 check (quantity between 1 and 20),
  created_at timestamptz not null default now()
);
create index if not exists gift_packages_enquiry_id_idx on public.gift_packages(enquiry_id);
create index if not exists gift_package_items_package_id_idx on public.gift_package_items(gift_package_id);
create index if not exists gift_package_addons_package_id_idx on public.gift_package_addons(gift_package_id);
alter table public.gift_packages enable row level security;
alter table public.gift_package_items enable row level security;
alter table public.gift_package_addons enable row level security;
drop policy if exists "Admins read gift packages" on public.gift_packages;
create policy "Admins read gift packages" on public.gift_packages for select to authenticated using (public.is_admin());
drop policy if exists "Admins read gift package items" on public.gift_package_items;
create policy "Admins read gift package items" on public.gift_package_items for select to authenticated using (exists (select 1 from public.gift_packages gp where gp.id = gift_package_id and public.is_admin()));
drop policy if exists "Admins read gift package addons" on public.gift_package_addons;
create policy "Admins read gift package addons" on public.gift_package_addons for select to authenticated using (exists (select 1 from public.gift_packages gp where gp.id = gift_package_id and public.is_admin()));
create or replace function public.save_enquiry_gift_packages(p_enquiry_id uuid, p_packages jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_package jsonb; v_item jsonb; v_addon jsonb; v_package_id uuid;
  v_product_id uuid; v_product_name text; v_product_price numeric(12,2);
  v_number integer := 0; v_qty integer;
begin
  if p_packages is null or jsonb_typeof(p_packages) <> 'array' or jsonb_array_length(p_packages) < 1 or jsonb_array_length(p_packages) > 20 then
    raise exception 'An order must contain between 1 and 20 gift packages.';
  end if;
  if not exists (select 1 from public.enquiries where id = p_enquiry_id) then raise exception 'Enquiry not found.'; end if;
  delete from public.gift_packages where enquiry_id = p_enquiry_id;
  for v_package in select value from jsonb_array_elements(p_packages) loop
    v_number := v_number + 1;
    if jsonb_typeof(v_package->'items') <> 'array' or jsonb_array_length(v_package->'items') < 1 or jsonb_array_length(v_package->'items') > 20 then
      raise exception 'Each gift package must contain at least one product.';
    end if;
    insert into public.gift_packages(enquiry_id,package_number,recipient_name,occasion,delivery_date,delivery_address,delivery_postcode,delivery_latitude,delivery_longitude,delivery_instructions,recipient_message,notes)
    values (p_enquiry_id,v_number,nullif(left(trim(v_package->>'recipientName'),160),''),nullif(left(trim(v_package->>'occasion'),120),''),nullif(v_package->>'deliveryDate','')::date,nullif(left(trim(v_package->>'deliveryAddress'),1200),''),nullif(left(trim(v_package->>'deliveryPostcode'),20),''),nullif(v_package->>'deliveryLat','')::double precision,nullif(v_package->>'deliveryLon','')::double precision,nullif(left(trim(v_package->>'deliveryInstructions'),1200),''),nullif(left(trim(v_package->>'recipientMessage'),2000),''),nullif(left(trim(v_package->>'notes'),2000),'')) returning id into v_package_id;
    for v_item in select value from jsonb_array_elements(v_package->'items') loop
      v_product_id := (v_item->>'productId')::uuid; v_qty := (v_item->>'quantity')::integer;
      if v_qty < 1 or v_qty > 20 then raise exception 'Invalid product quantity.'; end if;
      select name,price into v_product_name,v_product_price from public.products where id=v_product_id and status='published';
      if v_product_name is null then raise exception 'A selected product is no longer available.'; end if;
      insert into public.gift_package_items(gift_package_id,product_id,product_name_snapshot,unit_price_snapshot,quantity) values(v_package_id,v_product_id,v_product_name,v_product_price,v_qty);
    end loop;
    if jsonb_typeof(v_package->'addons')='array' then
      for v_addon in select value from jsonb_array_elements(v_package->'addons') loop
        insert into public.gift_package_addons(gift_package_id,addon_name,quantity)
        values(v_package_id,left(trim(v_addon->>'name'),160),greatest(1,least(20,coalesce((v_addon->>'quantity')::integer,1))));
      end loop;
    end if;
  end loop;
end; $$;
revoke all on function public.save_enquiry_gift_packages(uuid,jsonb) from public;
grant execute on function public.save_enquiry_gift_packages(uuid,jsonb) to anon, authenticated;
