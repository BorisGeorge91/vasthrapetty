create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  quote text not null,
  image_path text,
  display_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.testimonials enable row level security;
grant select on public.testimonials to anon, authenticated;
grant insert, update, delete on public.testimonials to authenticated;

drop policy if exists "Published testimonials are public" on public.testimonials;
create policy "Published testimonials are public"
on public.testimonials for select to anon, authenticated
using (is_published or public.is_admin());

drop policy if exists "Admins manage testimonials" on public.testimonials;
create policy "Admins manage testimonials"
on public.testimonials for all to authenticated
using (public.is_admin()) with check (public.is_admin());

create index if not exists testimonials_public_order_idx
on public.testimonials (is_published, display_order, created_at desc);

insert into public.testimonials (customer_name, quote, image_path, display_order, is_published)
select v.customer_name, v.quote, v.image_path, v.display_order, true
from (values
  ('Ananya Rao', 'The hamper felt thoughtful from the packaging to the smallest details. It made the occasion feel truly special.', 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=160&h=160&fit=crop&crop=faces', 1),
  ('Meera Nair', 'Beautifully put together, beautifully presented. The recipient loved every bit of it.', 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=160&h=160&fit=crop&crop=faces', 2),
  ('Ishita Menon', 'The custom hamper was exactly what I had in mind. Such a lovely gifting experience.', 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=160&h=160&fit=crop&crop=faces', 3),
  ('Rhea Kapoor', 'Elegant, personal and effortless. I will definitely be coming back for the next celebration.', 'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?w=160&h=160&fit=crop&crop=faces', 4),
  ('Diya Shah', 'Every detail looked considered. It felt like receiving a gift chosen with so much care.', 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=160&h=160&fit=crop&crop=faces', 5),
  ('Nisha Thomas', 'The team made the whole process easy and the final hamper looked gorgeous.', 'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=160&h=160&fit=crop&crop=faces', 6)
) as v(customer_name, quote, image_path, display_order)
where not exists (
  select 1 from public.testimonials existing
  where existing.customer_name = v.customer_name and existing.quote = v.quote
);
