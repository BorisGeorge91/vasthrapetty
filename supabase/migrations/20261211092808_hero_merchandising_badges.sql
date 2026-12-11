alter table public.products
  add column if not exists hero_badge_label text,
  add column if not exists hero_badge_subtitle text;
alter table public.curated_hampers
  add column if not exists is_hero boolean not null default false,
  add column if not exists hero_badge_label text,
  add column if not exists hero_badge_subtitle text;
alter table public.products
  drop constraint if exists products_hero_badge_label_length,
  drop constraint if exists products_hero_badge_subtitle_length,
  add constraint products_hero_badge_label_length check (hero_badge_label is null or char_length(hero_badge_label) <= 32),
  add constraint products_hero_badge_subtitle_length check (hero_badge_subtitle is null or char_length(hero_badge_subtitle) <= 64);
alter table public.curated_hampers
  drop constraint if exists curated_hampers_hero_badge_label_length,
  drop constraint if exists curated_hampers_hero_badge_subtitle_length,
  add constraint curated_hampers_hero_badge_label_length check (hero_badge_label is null or char_length(hero_badge_label) <= 32),
  add constraint curated_hampers_hero_badge_subtitle_length check (hero_badge_subtitle is null or char_length(hero_badge_subtitle) <= 64);
create index if not exists products_hero_published_idx on public.products(is_hero, status, created_at desc);
create index if not exists curated_hampers_hero_published_idx on public.curated_hampers(is_hero, status, created_at desc);
