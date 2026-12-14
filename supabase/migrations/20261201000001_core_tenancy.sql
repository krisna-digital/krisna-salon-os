-- KRISNA SalonOS — 001 Core tenancy: extensions, enums, tenants, members, plans
create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ───────── Enums ─────────
create type public.member_role as enum ('owner','admin','cashier','therapist','customer');
create type public.appointment_status as enum ('pending','confirmed','arrived','in_progress','completed','cancelled','no_show');
create type public.booking_source as enum ('public_website','dashboard','walk_in','internal_schedule');
create type public.resource_kind as enum ('bed','alternative');
create type public.override_kind as enum ('alternative_facility','overbooking');
create type public.session_status as enum ('scheduled','confirmed','arrived','in_progress','completed','cancelled','no_show');
create type public.scheduling_source as enum ('customer_booking','staff_scheduled');
create type public.customer_confirmation as enum ('pending','confirmed','declined','not_required');
create type public.plan_status as enum ('active','completed','cancelled','paused');
create type public.payment_status as enum ('unpaid','partial','paid','refunded','void');
create type public.payment_method as enum ('cash','bank_transfer','qris','other');
create type public.commission_type as enum ('percent','fixed');
create type public.stock_movement_type as enum ('purchase_in','sale_out','treatment_use','adjustment','return_in','return_out');
create type public.subscription_status as enum ('trial','active','past_due','expired','cancelled');
create type public.product_kind as enum ('retail','treatment_material');

-- ───────── Utility ─────────
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- ───────── Plans (platform-level) ─────────
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  price_idr bigint not null default 0 check (price_idr >= 0),
  max_branches int check (max_branches is null or max_branches > 0),
  max_employees int check (max_employees is null or max_employees > 0),
  max_customers int check (max_customers is null or max_customers > 0),
  max_storage_mb int check (max_storage_mb is null or max_storage_mb > 0),
  feature_reports boolean not null default true,
  feature_inventory boolean not null default true,
  feature_treatment_programs boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────── Salons ─────────
create table public.salons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  tagline text,
  description text,
  logo_path text,
  cover_path text,
  brand_color text not null default '#0f766e' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  address text,
  whatsapp text,
  timezone text not null default 'Asia/Makassar',
  show_therapists boolean not null default false,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_salons_updated before update on public.salons for each row execute function public.set_updated_at();

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null,
  address text,
  phone text,
  open_hours jsonb not null default '{"mon":["09:00","20:00"],"tue":["09:00","20:00"],"wed":["09:00","20:00"],"thu":["09:00","20:00"],"fri":["09:00","20:00"],"sat":["09:00","20:00"],"sun":null}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (salon_id, name),
  unique (id, salon_id)
);
create trigger trg_branches_updated before update on public.branches for each row execute function public.set_updated_at();

-- ───────── Profiles (1:1 auth.users) ─────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), nullif(new.raw_user_meta_data->>'phone',''))
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ───────── Membership ─────────
create table public.salon_members (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null,
  is_active boolean not null default true,
  -- granular permissions, set by owner (e.g. {"schedule_next":true,"override":true,"manage_cash":true})
  permissions jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (salon_id, user_id, role)
);
create index idx_salon_members_user on public.salon_members(user_id) where is_active;
create index idx_salon_members_salon on public.salon_members(salon_id) where is_active;
create trigger trg_members_updated before update on public.salon_members for each row execute function public.set_updated_at();

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  plan_id uuid not null references public.plans(id),
  status public.subscription_status not null default 'trial',
  payment_status public.payment_status not null default 'unpaid',
  starts_on date not null default current_date,
  ends_on date,
  notes text,
  changed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index idx_subscriptions_salon on public.subscriptions(salon_id, created_at desc);
create trigger trg_subs_updated before update on public.subscriptions for each row execute function public.set_updated_at();

create table public.salon_settings (
  salon_id uuid primary key references public.salons(id) on delete cascade,
  currency text not null default 'IDR',
  tax_percent numeric(5,2) not null default 0 check (tax_percent between 0 and 100),
  receipt_footer text default 'Terima kasih atas kunjungan Anda',
  wa_templates jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create trigger trg_settings_updated before update on public.salon_settings for each row execute function public.set_updated_at();

-- Tenant-integrity helper: composite FK target for (id, salon_id) is declared per table.
