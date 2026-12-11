-- V1 storefront merchandising, testimonials and customer lifecycle analytics.
alter table public.products
  add column if not exists is_hero boolean not null default false,
  add column if not exists hero_badge text,
  add column if not exists offer_starts_at timestamptz,
  add column if not exists offer_ends_at timestamptz,
  add column if not exists compare_at_price numeric(12,2),
  add column if not exists is_out_of_stock boolean not null default false;

create index if not exists products_hero_status_idx
  on public.products(is_hero, status, created_at desc);

create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (length(trim(customer_name)) between 1 and 120),
  quote text not null check (length(trim(quote)) between 1 and 1200),
  image_path text,
  display_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists testimonials_published_order_idx
  on public.testimonials(is_published, display_order, created_at desc);
alter table public.testimonials enable row level security;
drop policy if exists "Published testimonials are public" on public.testimonials;
create policy "Published testimonials are public"
  on public.testimonials for select to anon, authenticated
  using (is_published or public.is_admin());
drop policy if exists "Admins manage testimonials" on public.testimonials;
create policy "Admins manage testimonials"
  on public.testimonials for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop trigger if exists testimonials_set_updated_at on public.testimonials;
create trigger testimonials_set_updated_at before update on public.testimonials
  for each row execute function public.set_updated_at();

create table if not exists public.customer_lifecycle_events (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid references public.enquiries(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  event_type text not null check (event_type in (
    'enquiry_created','product_interest','checkout_started','payment_succeeded',
    'order_processing','order_shipped','order_delivered','review_submitted'
  )),
  event_key text unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists lifecycle_events_enquiry_type_date_idx
  on public.customer_lifecycle_events(enquiry_id, event_type, created_at);
create index if not exists lifecycle_events_type_date_idx
  on public.customer_lifecycle_events(event_type, created_at);
alter table public.customer_lifecycle_events enable row level security;
drop policy if exists "Admins read lifecycle events" on public.customer_lifecycle_events;
create policy "Admins read lifecycle events"
  on public.customer_lifecycle_events for select to authenticated
  using (public.is_admin());

-- Public event collection is intentionally narrow and does not expose event rows.
create or replace function public.record_customer_lifecycle_event(
  p_event_type text,
  p_enquiry_id uuid default null,
  p_product_id uuid default null,
  p_event_key text default null,
  p_metadata jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_id uuid;
begin
  -- Browser callers may record only pre-purchase intent. Financial and fulfilment
  -- events are written by database triggers from authoritative records.
  if p_event_type not in ('product_interest','checkout_started') then
    raise exception 'This lifecycle event is recorded by the system.';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' or pg_column_size(p_metadata) > 4000 then
    raise exception 'Invalid event metadata.';
  end if;
  if p_enquiry_id is not null and not exists (select 1 from public.enquiries where id = p_enquiry_id) then
    raise exception 'Enquiry not found.';
  end if;
  if p_product_id is not null and not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'Product not found.';
  end if;
  insert into public.customer_lifecycle_events(enquiry_id,product_id,event_type,event_key,metadata)
  values (p_enquiry_id,p_product_id,p_event_type,nullif(left(p_event_key,160),''),p_metadata)
  on conflict (event_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.record_customer_lifecycle_event(text,uuid,uuid,text,jsonb) from public;
grant execute on function public.record_customer_lifecycle_event(text,uuid,uuid,text,jsonb) to anon, authenticated;

-- Keep existing authoritative records in sync with lifecycle analytics.
create or replace function public.capture_enquiry_lifecycle_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.customer_lifecycle_events(enquiry_id,event_type,event_key,metadata,created_at)
  values (new.id,'enquiry_created','enquiry_created:' || new.id::text,jsonb_build_object('source','website'),new.created_at)
  on conflict (event_key) do nothing;
  return new;
end;
$$;
drop trigger if exists enquiries_capture_lifecycle_event on public.enquiries;
create trigger enquiries_capture_lifecycle_event after insert on public.enquiries
  for each row execute function public.capture_enquiry_lifecycle_event();

-- Public catalogue visibility is unchanged; only the existing admin policies can edit merchandising fields.

create or replace function public.capture_payment_lifecycle_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status in ('succeeded','partially_refunded','refunded')
    and (tg_op = 'INSERT' or old.status not in ('succeeded','partially_refunded','refunded')) then
    insert into public.customer_lifecycle_events(enquiry_id,event_type,event_key,metadata,created_at)
    values (new.enquiry_id,'payment_succeeded','payment_succeeded:' || new.id::text,
      jsonb_build_object('payment_id',new.id,'amount',new.amount,'currency',new.currency),coalesce(new.paid_at,new.created_at))
    on conflict (event_key) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists payments_capture_lifecycle_event on public.payments;
create trigger payments_capture_lifecycle_event after insert or update of status on public.payments
  for each row execute function public.capture_payment_lifecycle_event();

create or replace function public.capture_package_lifecycle_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_event text;
begin
  if new.preparation_status <> old.preparation_status and new.preparation_status in ('in_progress','packed','quality_checked') then
    v_event := 'order_processing';
  elsif new.dispatch_status <> old.dispatch_status and new.dispatch_status in ('dispatched','in_transit','delivery_attempted') then
    v_event := 'order_shipped';
  elsif new.dispatch_status <> old.dispatch_status and new.dispatch_status = 'delivered' then
    v_event := 'order_delivered';
  elsif new.review_status <> old.review_status and new.review_status in ('received','published') then
    v_event := 'review_submitted';
  else
    return new;
  end if;
  insert into public.customer_lifecycle_events(enquiry_id,event_type,event_key,metadata)
  values (new.enquiry_id,v_event,v_event || ':' || new.id::text || ':' || coalesce(new.preparation_status,'') || ':' || coalesce(new.dispatch_status,'') || ':' || coalesce(new.review_status,''),
    jsonb_build_object('gift_package_id',new.id,'package_number',new.package_number))
  on conflict (event_key) do nothing;
  return new;
end;
$$;
drop trigger if exists gift_packages_capture_lifecycle_event on public.gift_packages;
create trigger gift_packages_capture_lifecycle_event after update on public.gift_packages
  for each row execute function public.capture_package_lifecycle_event();
