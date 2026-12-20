-- Optional inventory quantities. NULL means unlimited; zero means sold out.
alter table public.products
  add column if not exists stock_quantity integer null
  check (stock_quantity is null or stock_quantity >= 0);

-- Reservations hold stock during checkout and are consumed only after verified payment.
create table if not exists public.inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  payment_id uuid null references public.payments(id) on delete set null,
  status text not null default 'reserved'
    check (status in ('reserved','committed','released','expired')),
  expires_at timestamptz not null default (now() + interval '20 minutes'),
  created_at timestamptz not null default now(),
  committed_at timestamptz null,
  released_at timestamptz null
);

create table if not exists public.inventory_reservation_items (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.inventory_reservations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unique (reservation_id, product_id)
);

create index if not exists inventory_reservations_active_expiry_idx
  on public.inventory_reservations(status, expires_at);
create index if not exists inventory_reservation_items_product_idx
  on public.inventory_reservation_items(product_id);

alter table public.inventory_reservations enable row level security;
alter table public.inventory_reservation_items enable row level security;
revoke all on public.inventory_reservations from anon, authenticated;
revoke all on public.inventory_reservation_items from anon, authenticated;
