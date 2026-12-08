-- Catalogue and hamper composition model: products, add-ons, and fixed curated hampers.
alter table public.products
  add column if not exists catalogue_type text not null default 'product'
  check (catalogue_type in ('product','addon'));

create index if not exists products_catalogue_type_status_idx
  on public.products(catalogue_type, status, created_at desc);

create table if not exists public.curated_hampers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  price numeric(12,2) not null check (price >= 0),
  currency text not null default 'INR',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.curated_hamper_images (
  id uuid primary key default gen_random_uuid(),
  curated_hamper_id uuid not null references public.curated_hampers(id) on delete cascade,
  storage_path text not null,
  alt_text text,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.curated_hamper_components (
  id uuid primary key default gen_random_uuid(),
  curated_hamper_id uuid not null references public.curated_hampers(id) on delete cascade,
  component_type text not null check (component_type in ('product','addon')),
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null default 1 check (quantity between 1 and 20),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique(curated_hamper_id, component_type, product_id)
);

alter table public.gift_packages
  add column if not exists hamper_type text not null default 'custom'
    check (hamper_type in ('custom','curated')),
  add column if not exists curated_hamper_id uuid references public.curated_hampers(id) on delete set null,
  add column if not exists hamper_name_snapshot text,
  add column if not exists hamper_price_snapshot numeric(12,2);

alter table public.gift_package_addons
  add column if not exists addon_product_id uuid references public.products(id) on delete set null;

create index if not exists curated_hampers_status_created_idx
  on public.curated_hampers(status, created_at desc);
create index if not exists curated_hamper_components_hamper_idx
  on public.curated_hamper_components(curated_hamper_id, display_order);
create index if not exists gift_packages_curated_hamper_idx
  on public.gift_packages(curated_hamper_id);

drop trigger if exists curated_hampers_set_updated_at on public.curated_hampers;
create trigger curated_hampers_set_updated_at before update on public.curated_hampers
for each row execute function public.set_updated_at();

alter table public.curated_hampers enable row level security;
alter table public.curated_hamper_images enable row level security;
alter table public.curated_hamper_components enable row level security;

drop policy if exists "Published curated hampers are public" on public.curated_hampers;
create policy "Published curated hampers are public" on public.curated_hampers
for select to anon, authenticated using (status = 'published' or public.is_admin());
drop policy if exists "Admins manage curated hampers" on public.curated_hampers;
create policy "Admins manage curated hampers" on public.curated_hampers
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Published curated hamper images are public" on public.curated_hamper_images;
create policy "Published curated hamper images are public" on public.curated_hamper_images
for select to anon, authenticated using (
  exists (select 1 from public.curated_hampers h where h.id = curated_hamper_id and h.status = 'published')
  or public.is_admin()
);
drop policy if exists "Admins manage curated hamper images" on public.curated_hamper_images;
create policy "Admins manage curated hamper images" on public.curated_hamper_images
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Published curated hamper components are public" on public.curated_hamper_components;
create policy "Published curated hamper components are public" on public.curated_hamper_components
for select to anon, authenticated using (
  exists (select 1 from public.curated_hampers h where h.id = curated_hamper_id and h.status = 'published')
  or public.is_admin()
);
drop policy if exists "Admins manage curated hamper components" on public.curated_hamper_components;
create policy "Admins manage curated hamper components" on public.curated_hamper_components
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.validate_curated_hamper_component()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_type text; v_status text;
begin
  select catalogue_type, status into v_type, v_status from public.products where id = new.product_id;
  if v_type is null or v_type <> new.component_type then
    raise exception 'Curated hamper component type does not match its catalogue item.';
  end if;
  if v_status <> 'published' then
    raise exception 'Only published catalogue items can be included in a curated hamper.';
  end if;
  return new;
end; $$;
drop trigger if exists curated_hamper_component_validate on public.curated_hamper_components;
create trigger curated_hamper_component_validate before insert or update on public.curated_hamper_components
for each row execute function public.validate_curated_hamper_component();

create or replace function public.save_enquiry_gift_packages(p_enquiry_id uuid, p_packages jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_package jsonb; v_item jsonb; v_addon jsonb; v_component record;
  v_package_id uuid; v_product_id uuid; v_product_name text; v_product_price numeric(12,2);
  v_hamper_id uuid; v_hamper_name text; v_hamper_price numeric(12,2);
  v_type text; v_number integer := 0; v_qty integer; v_addon_id uuid; v_addon_name text; v_addon_price numeric(12,2);
begin
  if p_packages is null or jsonb_typeof(p_packages) <> 'array' or jsonb_array_length(p_packages) < 1 or jsonb_array_length(p_packages) > 20 then
    raise exception 'An order must contain between 1 and 20 gift packages.';
  end if;
  if not exists (select 1 from public.enquiries where id = p_enquiry_id) then raise exception 'Enquiry not found.'; end if;
  delete from public.gift_packages where enquiry_id = p_enquiry_id;
  delete from public.enquiry_items where enquiry_id = p_enquiry_id;
  delete from public.enquiry_addons where enquiry_id = p_enquiry_id;

  for v_package in select value from jsonb_array_elements(p_packages) loop
    v_number := v_number + 1;
    v_type := coalesce(v_package->>'hamperType','custom');
    if v_type not in ('custom','curated') then raise exception 'Invalid hamper type.'; end if;
    if nullif(trim(v_package->>'recipientMessage'),'') is null then raise exception 'Every physical hamper must have its own personal message.'; end if;
    v_hamper_id := null; v_hamper_name := null; v_hamper_price := null;
    if v_type = 'curated' then
      v_hamper_id := (v_package->>'curatedHamperId')::uuid;
      select name, price into v_hamper_name, v_hamper_price from public.curated_hampers where id = v_hamper_id and status = 'published';
      if v_hamper_name is null then raise exception 'This curated hamper is no longer available.'; end if;
      if not exists (select 1 from public.curated_hamper_components where curated_hamper_id = v_hamper_id) then raise exception 'This curated hamper has no configured contents.'; end if;
    else
      if jsonb_typeof(v_package->'items') <> 'array' or jsonb_array_length(v_package->'items') < 1 or jsonb_array_length(v_package->'items') > 20 then raise exception 'Each custom hamper must contain at least one product.'; end if;
    end if;

    insert into public.gift_packages(enquiry_id,package_number,recipient_name,occasion,delivery_date,delivery_address,delivery_postcode,delivery_latitude,delivery_longitude,delivery_instructions,recipient_message,notes,hamper_type,curated_hamper_id,hamper_name_snapshot,hamper_price_snapshot)
    values (p_enquiry_id,v_number,nullif(left(trim(v_package->>'recipientName'),160),''),nullif(left(trim(v_package->>'occasion'),120),''),nullif(v_package->>'deliveryDate','')::date,nullif(left(trim(v_package->>'deliveryAddress'),1200),''),nullif(left(trim(v_package->>'deliveryPostcode'),20),''),nullif(v_package->>'deliveryLat','')::double precision,nullif(v_package->>'deliveryLon','')::double precision,nullif(left(trim(v_package->>'deliveryInstructions'),1200),''),left(trim(v_package->>'recipientMessage'),2000),nullif(left(trim(v_package->>'notes'),2000),''),v_type,v_hamper_id,v_hamper_name,v_hamper_price)
    returning id into v_package_id;

    if v_type = 'curated' then
      insert into public.enquiry_items(enquiry_id,product_id,product_name_snapshot,unit_price_snapshot,quantity)
      values(p_enquiry_id,null,v_hamper_name,v_hamper_price,1);
      for v_component in select c.component_type,c.product_id,c.quantity,p.name,p.price from public.curated_hamper_components c join public.products p on p.id=c.product_id where c.curated_hamper_id=v_hamper_id order by c.display_order,c.created_at loop
        if v_component.component_type = 'product' then
          insert into public.gift_package_items(gift_package_id,product_id,product_name_snapshot,unit_price_snapshot,quantity) values(v_package_id,v_component.product_id,v_component.name,v_component.price,v_component.quantity);
        else
          insert into public.gift_package_addons(gift_package_id,addon_product_id,addon_name,quantity) values(v_package_id,v_component.product_id,v_component.name,v_component.quantity);
        end if;
      end loop;
    else
      for v_item in select value from jsonb_array_elements(v_package->'items') loop
        v_product_id := (v_item->>'productId')::uuid; v_qty := (v_item->>'quantity')::integer;
        if v_qty < 1 or v_qty > 20 then raise exception 'Invalid product quantity.'; end if;
        select name,price into v_product_name,v_product_price from public.products where id=v_product_id and status='published' and catalogue_type='product';
        if v_product_name is null then raise exception 'A selected product is no longer available.'; end if;
        insert into public.gift_package_items(gift_package_id,product_id,product_name_snapshot,unit_price_snapshot,quantity) values(v_package_id,v_product_id,v_product_name,v_product_price,v_qty);
        insert into public.enquiry_items(enquiry_id,product_id,product_name_snapshot,unit_price_snapshot,quantity) values(p_enquiry_id,v_product_id,v_product_name,v_product_price,v_qty);
      end loop;
    end if;

    if jsonb_typeof(v_package->'addons')='array' then
      for v_addon in select value from jsonb_array_elements(v_package->'addons') loop
        v_addon_id := nullif(v_addon->>'addonId','')::uuid;
        if v_addon_id is not null then
          select name,price into v_addon_name,v_addon_price from public.products where id=v_addon_id and status='published' and catalogue_type='addon';
          if v_addon_name is null then raise exception 'A selected add-on is no longer available.'; end if;
          insert into public.gift_package_addons(gift_package_id,addon_product_id,addon_name,quantity) values(v_package_id,v_addon_id,v_addon_name,greatest(1,least(20,coalesce((v_addon->>'quantity')::integer,1))));
          insert into public.enquiry_addons(enquiry_id,addon_name) values(p_enquiry_id,v_addon_name);
        elsif nullif(trim(v_addon->>'name'),'') is not null then
          insert into public.gift_package_addons(gift_package_id,addon_name,quantity) values(v_package_id,left(trim(v_addon->>'name'),160),greatest(1,least(20,coalesce((v_addon->>'quantity')::integer,1))));
          insert into public.enquiry_addons(enquiry_id,addon_name) values(p_enquiry_id,left(trim(v_addon->>'name'),160));
        end if;
      end loop;
    end if;
  end loop;
end; $$;
revoke all on function public.save_enquiry_gift_packages(uuid,jsonb) from public;
grant execute on function public.save_enquiry_gift_packages(uuid,jsonb) to anon, authenticated;
