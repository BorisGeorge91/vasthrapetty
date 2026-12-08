alter table public.enquiries
  add column if not exists order_stage text not null default 'enquiry_received'
  check (order_stage in ('enquiry_received','qualified','order_confirmed','payment_received','cancelled'));
alter table public.gift_packages
  add column if not exists preparation_status text not null default 'not_started'
    check (preparation_status in ('not_started','in_progress','packed','quality_checked')),
  add column if not exists dispatch_status text not null default 'not_dispatched'
    check (dispatch_status in ('not_dispatched','dispatched','in_transit','delivery_attempted','delivered')),
  add column if not exists customer_confirmation_status text not null default 'awaiting_confirmation'
    check (customer_confirmation_status in ('awaiting_confirmation','confirmation_requested','confirmed','issue_reported')),
  add column if not exists review_status text not null default 'not_requested'
    check (review_status in ('not_requested','requested','received','published','no_response')),
  add column if not exists review_rating smallint check (review_rating between 1 and 5),
  add column if not exists customer_confirmed_at timestamptz,
  add column if not exists review_received_at timestamptz;
create index if not exists enquiries_order_stage_idx on public.enquiries(order_stage);
create index if not exists gift_packages_dispatch_status_idx on public.gift_packages(dispatch_status);
create index if not exists gift_packages_confirmation_status_idx on public.gift_packages(customer_confirmation_status);
create index if not exists gift_packages_review_status_idx on public.gift_packages(review_status);
