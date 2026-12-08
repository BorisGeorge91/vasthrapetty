create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  amount numeric(12,2) not null check (amount >= 0),
  currency text not null default 'INR',
  provider text not null,
  payment_method text,
  status text not null default 'created' check (status in ('created','pending','succeeded','failed','partially_refunded','refunded')),
  provider_order_id text,
  provider_payment_id text,
  provider_signature_verified boolean not null default false,
  gateway_fee numeric(12,2),
  settlement_amount numeric(12,2),
  refunded_amount numeric(12,2) not null default 0 check (refunded_amount >= 0),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  settled_at timestamptz,
  refunded_at timestamptz,
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  constraint payments_provider_payment_unique unique (provider, provider_payment_id)
);
create index if not exists payments_enquiry_id_idx on public.payments(enquiry_id);
create index if not exists payments_status_created_idx on public.payments(status, created_at desc);
alter table public.payments enable row level security;
drop policy if exists "Admins can read payments" on public.payments;
create policy "Admins can read payments" on public.payments for select to authenticated using (public.is_admin());
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
