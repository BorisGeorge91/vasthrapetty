alter table public.customers
 add column if not exists birthday date,
 add column if not exists city text,
 add column if not exists tags text[] not null default '{}',
 add column if not exists notes text,
 add column if not exists whatsapp_marketing_consent boolean not null default false,
 add column if not exists sms_marketing_consent boolean not null default false,
 add column if not exists email_marketing_consent boolean not null default false,
 add column if not exists updated_at timestamptz not null default now();
create table if not exists public.crm_settings (id boolean primary key default true check(id), whatsapp_business_number text, updated_at timestamptz not null default now());
alter table public.crm_settings enable row level security;
drop policy if exists "Admins manage CRM settings" on public.crm_settings;
create policy "Admins manage CRM settings" on public.crm_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins manage customers" on public.customers;
create policy "Admins manage customers" on public.customers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create index if not exists customers_created_at_idx on public.customers(created_at desc);
create index if not exists customers_whatsapp_number_idx on public.customers(whatsapp_number);