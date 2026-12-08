-- Track simulated checkout attempts separately from the enquiry workflow status.
alter table public.enquiries
  add column if not exists demo_payment_status text not null default 'not_attempted'
    check (demo_payment_status in ('not_attempted','failed','succeeded')),
  add column if not exists demo_payment_amount numeric(12,2),
  add column if not exists demo_payment_attempt_count integer not null default 0
    check (demo_payment_attempt_count >= 0),
  add column if not exists demo_payment_updated_at timestamptz;

create or replace function public.record_demo_payment(p_enquiry_id uuid, p_status text)
returns table (
  demo_payment_status text,
  demo_payment_amount numeric,
  demo_payment_attempt_count integer,
  demo_payment_updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_amount numeric(12,2);
begin
  if p_status not in ('failed','succeeded') then
    raise exception 'Invalid demo payment status.';
  end if;

  select coalesce(sum(coalesce(ei.unit_price_snapshot, 0) * greatest(coalesce(ei.quantity, 1), 1)), 0)::numeric(12,2)
    into v_amount
    from public.enquiry_items ei
    where ei.enquiry_id = p_enquiry_id;

  update public.enquiries e
    set demo_payment_status = p_status,
        demo_payment_amount = v_amount,
        demo_payment_attempt_count = e.demo_payment_attempt_count + 1,
        demo_payment_updated_at = now()
    where e.id = p_enquiry_id
    returning e.demo_payment_status, e.demo_payment_amount, e.demo_payment_attempt_count, e.demo_payment_updated_at
    into demo_payment_status, demo_payment_amount, demo_payment_attempt_count, demo_payment_updated_at;

  if not found then raise exception 'Enquiry not found.'; end if;
  return next;
end;
$$;

revoke all on function public.record_demo_payment(uuid, text) from public;
grant execute on function public.record_demo_payment(uuid, text) to anon, authenticated;
