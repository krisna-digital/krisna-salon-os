-- Public salon directory: lets customers discover salons without knowing the slug.
-- Exposes only fields that are already shown on each salon's public page.
create or replace function public.list_public_salons() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', s.slug,
    'name', s.name,
    'tagline', s.tagline,
    'logo_path', s.logo_path,
    'cover_path', s.cover_path,
    'brand_color', s.brand_color,
    'address', s.address
  ) order by s.name), '[]'::jsonb)
  from public.salons s
  where s.is_active
$$;

grant execute on function public.list_public_salons() to anon, authenticated;
