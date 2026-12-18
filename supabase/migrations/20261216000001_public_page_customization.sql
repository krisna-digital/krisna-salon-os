-- Public page customization: owner-editable content for the public salon site.
-- Store free-form presentation fields in one jsonb object so new copy/visibility
-- options do not need a new column each time. Only whitelisted public fields are
-- ever returned by get_public_salon(); no customer data is involved.

alter table public.salons
  add column if not exists public_settings jsonb not null default '{}'::jsonb;

alter table public.salons drop constraint if exists salons_public_settings_object;
alter table public.salons
  add constraint salons_public_settings_object check (jsonb_typeof(public_settings) = 'object');

-- Owner-only writes are enforced by the existing salons_update RLS policy.
grant update (public_settings, timezone) on public.salons to authenticated;

create or replace function public.get_public_salon(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'name', s.name, 'tagline', s.tagline, 'description', s.description, 'logo_path', s.logo_path, 'cover_path', s.cover_path,
    'brand_color', s.brand_color, 'address', s.address, 'whatsapp', s.whatsapp, 'timezone', s.timezone,
    'public_settings', coalesce(s.public_settings, '{}'::jsonb),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'address', b.address, 'phone', b.phone, 'open_hours', b.open_hours,
                 'allow_public_booking', coalesce(bs.allow_public_booking, true), 'slot_step_minutes', coalesce(bs.slot_step_minutes, 30)) order by b.name)
                 from public.branches b left join public.booking_settings bs on bs.branch_id = b.id where b.salon_id = s.id and b.is_active), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort_order, c.name) from public.service_categories c where c.salon_id = s.id), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'category_id', v.category_id, 'name', v.name, 'description', v.description,
                 'photo_path', v.photo_path, 'price', v.price, 'duration_min', v.duration_min) order by v.name) from public.services v where v.salon_id = s.id and v.is_active), '[]'::jsonb),
    'therapists', case when s.show_therapists then coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'full_name', e.full_name, 'position', e.position, 'photo_path', e.photo_path) order by e.full_name)
                 from public.employees e where e.salon_id = s.id and e.is_active and e.is_bookable), '[]'::jsonb) else '[]'::jsonb end)
  from public.salons s where s.slug = p_slug and s.is_active
$$;

grant execute on function public.get_public_salon(text) to anon, authenticated;
